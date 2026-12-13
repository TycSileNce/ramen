import re, json, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
from collections import defaultdict

CN = {'二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10}

def clean(shop, n, date):
    s = shop
    m = re.match(r'^(\d{1,2})/(\d{1,2})\s+(.*)$', s)
    if m:
        date = f"{date[:4]}/{int(m.group(1)):02d}/{int(m.group(2)):02d}"
        s = m.group(3)
    if '3、4刷' in s:
        s = s.replace('不知不覺3、4刷了', '').strip()
    elif n is None:
        m = re.search(r'第(\d+)刷', s)
        if m:
            n = int(m.group(1)); s = s.replace(m.group(0), '')
        else:
            m = re.search(r'(\d+)\s*刷', s)
            if m:
                n = int(m.group(1)); s = s.replace(m.group(0), '')
            else:
                m = re.search(r'([二三四五六七八九十])[訪刷]', s)
                if m:
                    n = CN[m.group(1)]; s = s.replace(m.group(0), '')
                else:
                    m = re.search(r'[初首]訪', s)
                    if m:
                        n = 1; s = s.replace(m.group(0), '')
    s = re.sub(r'\s+', ' ', s).strip()
    return s, n, date

# (canonical name, predicate on cleaned text)
RULES = [
    ('麵屋雞金', lambda t: '麵屋雞金' in t),
    ('勝王', lambda t: '勝王' in t),
    ('湮鯱', lambda t: '湮鯱' in t),
    ('王董牛肉麵', lambda t: '王董' in t),
    ('鈞拉麵', lambda t: '鈞拉麵' in t),
    ('双豚ラーメン', lambda t: '双豚' in t or '雙豚' in t),
    ('木麒麟拉麵', lambda t: '木麒麟' in t),
    ('麒麟創作麵坊', lambda t: '麒麟創作' in t),
    ('仁王家(烹星)', lambda t: '仁王家' in t or '烹星' in t),
    ('塩琉-重慶店', lambda t: '塩琉' in t and '重慶' in t),
    ('塩琉 林森店', lambda t: '塩琉' in t),
    ('隣tonari 拉麵', lambda t: 'tonari' in t.lower()),
    ('豚人拉麵 台北漢口店', lambda t: '豚人' in t),
    ('創作麵坊·鮭之大助-板橋', lambda t: '鮭之大助' in t),
    ('五之神製作所', lambda t: '五之神' in t),
    ('古流拉麵', lambda t: '古流拉麵' in t),
    ('懸日拉麵', lambda t: '懸日' in t),
    ('麵屋武藏-神山', lambda t: '麵屋武藏' in t and '神山' in t),
    ('麵屋武藏-本店', lambda t: '麵屋武藏' in t),
    ('鬼金棒', lambda t: '鬼金棒' in t),
    ('旨燕', lambda t: '旨燕' in t),
    ('墨洋拉麵', lambda t: '墨洋' in t),
    ('麵屋鶴立', lambda t: '鶴立' in t),
    ('CHILL RAMEN', lambda t: 'chill ramen' in t.lower()),
    ('鷹流臺灣總店', lambda t: '鷹流臺灣' in t),
    ('丸舢拉麵', lambda t: '丸舢' in t),
    ('池音 雞白湯ラーメン', lambda t: '池音' in t),
    ('隱家拉麵', lambda t: t.startswith('隱家')),
    ('道樂拉麵 大北店', lambda t: '道樂' in t and '大北' in t),
    ('抱きしめ鯛', lambda t: '抱きしめ鯛' in t),
    ('鶏Soba 座銀', lambda t: '座銀' in t),
    ('魚堺', lambda t: '魚堺' in t),
    ('麵屋德家', lambda t: '麵屋德家' in t),
    ('桐生拉麵', lambda t: '桐生' in t),
    ('柑橘Shinn', lambda t: '柑橘Shinn' in t),
    ('二屋牡蠣拉麵', lambda t: '二屋' in t),
    ('你回來啦拉麵', lambda t: '你回來啦' in t),
    ('TakeOut Burger&Cafe', lambda t: 'TakeOut Burger' in t),
    ('KATSU 鑫', lambda t: 'KATSU' in t),
    ('THE·春日式料理', lambda t: 'THE' in t and '春' in t and ('長春' in t or '日式料理' in t)),
    ('合掌村', lambda t: '合掌村' in t),
    ('BELLINI Pasta Pasta', lambda t: 'BELLINI' in t),
]

def canon(t):
    for name, f in RULES:
        if f(t):
            return name
    return None

# 內文每行「品項 $價格 得分/5」（少數省略 /5，早期有 /4 換算成 5 分），只取拉麵：有麵、湯頭字樣的一定算，飯、炸物、飲料等配菜與總評不算
SCORE = re.compile(r'(\d+(?:\.\d+)?)\s*[/／]\s*([45])(?![\d.])')
BARE = re.compile(r'[$＄]\s*\d{2,4}\s+(\d(?:\.\d+)?)\s*$')
PRICE = re.compile(r'(?:NT\$|\$|＄)?\s*(\d{2,4})\s*(?:元|塊)?[\s,，、:：|｜\-－]*$')
NOODLE = re.compile(r'[麵麺湯]|豚骨|醬油|味噌|煮干|ラーメン|らーめん|そば|ソバ|soba|ramen|つけ|沾', re.I)
SIDE = re.compile(r'飯|丼|餃|炸|唐揚|雞塊|小菜|配菜|沙拉|蛋|刈包|taco|牛舌|啤酒|飲|可樂|汽水|咖啡|甜點|布丁|冰|總分|總評|整體|環境|服務|CP', re.I)

def scores(cap):
    out = []
    for line in (cap or '').splitlines():
        m = SCORE.search(line) or BARE.search(line)
        if not m:
            continue
        den = int(m.group(2)) if m.re is SCORE else 5
        s = round(float(m.group(1)) * 5 / den, 2)
        if s > 5:
            continue
        head = re.sub(r'(?:得分|評分|分數)?[\s:：]*$', '', line[:m.start(1)])
        pm = PRICE.search(head)
        if pm:
            head = head[:pm.start()]
        item = re.sub(r'[\s,，、:：|｜\-－]+$', '', re.sub(r'^\s*(?:\d+[.、)）]\s*)?[\-－—•・*#]*\s*', '', head))
        if len(item) > 30 or (not NOODLE.search(item) and SIDE.search(item)):
            continue
        out.append(dict(i=item, p=int(pm.group(1)) if pm else None, s=s))
    return out

try:
    CAPS = json.load(open(os.path.join(HERE, 'captions.json'), encoding='utf-8'))
except (OSError, ValueError):
    CAPS = {}

rows = []
seen_codes = set()
bad_lines = []
for line in open(os.path.join(HERE, 'raw.txt'), encoding='utf-8'):
    line = line.rstrip('\n')
    if not line:
        continue
    code, date, flag, n, shop = line.split('|', 4)
    # 只收格式正確的貼文代碼與日期，避免奇怪內容進到網頁
    if not re.fullmatch(r'[A-Za-z0-9_-]+', code) or not re.fullmatch(r'\d{4}/\d{2}/\d{2}', date):
        bad_lines.append(line)
        continue
    if code in seen_codes:
        continue
    seen_codes.add(code)
    n = int(n) if n else None
    s, n, date = clean(shop, n, date)
    if not s:
        continue
    rows.append(dict(code=code, date=date, flag=flag, n=n, t=s, r=scores(CAPS.get(code))))

groups = defaultdict(list)
for r in rows:
    name = canon(r['t'])
    key = name or r['t']
    r['g'] = key
    groups[key].append(r)

out = []
issues = []
for key, ps in groups.items():
    ps.sort(key=lambda r: (r['date'], r['code']))
    tagged = [p for p in ps if p['n'] is not None]
    if tagged:
        latest = max(tagged, key=lambda p: (p['date'], p['code']))
        extra = sum(1 for p in ps if p['n'] is None and (p['date'], p['code']) > (latest['date'], latest['code']))
        count = latest['n'] + extra
        basis = 'tag'
        # sanity: tags should not decrease over time
        prev = None
        for p in tagged:
            if prev is not None and p['n'] < prev['n']:
                issues.append(f"[tag decreases] {key}: {prev['date']} {prev['n']} -> {p['date']} {p['n']}")
            elif prev is not None and p['n'] - prev['n'] > 1:
                issues.append(f"[tag gap] {key}: {prev['date']} {prev['n']} -> {p['date']} {p['n']}")
            prev = p
        last_label = latest['t']
    else:
        count = len(ps)
        extra = 0
        basis = 'posts'
        last_label = ps[-1]['t']
    allr = [x for p in ps for x in p['r']]
    out.append(dict(
        name=key if canon(key) or len(ps) > 0 else key,
        count=count, basis=basis, extra=extra, latestTag=(latest['n'] if tagged else None),
        last=ps[-1]['date'], title=last_label,
        avg=round(sum(x['s'] for x in allr) / len(allr), 2) if allr else None,
        bowls=len(allr),
        posts=[dict(d=p['date'], n=p['n'], t=p['t'], c=p['code'], u=(p['flag'] == '*'), r=p['r']) for p in reversed(ps)],
    ))

out.sort(key=lambda g: (g['last']), reverse=True)

newest = max(r['date'] for r in rows)
meta = dict(total=len(rows), shops=len(out), newest=newest, since=min(r['date'] for r in rows))
data = json.dumps(dict(meta=meta, groups=out), ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

tpl = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read()
html = tpl.replace('/*DATA*/null', data)
open(os.path.join(HERE, 'index.html'), 'w', encoding='utf-8').write(html)

print('rows', len(rows), 'groups', len(out), 'newest', newest)
no_cap = [r for r in rows if r['code'] not in CAPS]
print('captions %d/%d, scored %d' % (len(rows) - len(no_cap), len(rows), sum(1 for r in rows if r['r'])))
if no_cap:
    print('--- %d posts without caption: run node fetch-ig.js --captions ---' % len(no_cap))
print('--- caption but no ramen score ---')
for r in rows:
    if r['code'] in CAPS and not r['r']:
        print(r['date'], r['code'], r['t'])
print('--- issues ---')
for l in bad_lines:
    print('[bad line skipped] ' + l)
for i in issues:
    print(i)
print('--- top shops ---')
for g in sorted(out, key=lambda g: -g['count'])[:30]:
    print(g['count'], g['basis'], '+%d' % g['extra'] if g['extra'] else '', g['name'], g['last'], len(g['posts']), 'posts')
