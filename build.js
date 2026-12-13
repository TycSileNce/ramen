const fs = require('fs');
const path = require('path');
const HERE = __dirname;

const CN = {'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10};

function clean(shop, n, date) {
  let s = shop;
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\s+(.*)$/);
  if (m) {
    date = `${date.slice(0,4)}/${String(+m[1]).padStart(2,'0')}/${String(+m[2]).padStart(2,'0')}`;
    s = m[3];
  }
  if (s.includes('3、4刷')) {
    s = s.replace('不知不覺3、4刷了', '').trim();
  } else if (n === null) {
    m = s.match(/第(\d+)刷/);
    if (m) { n = parseInt(m[1],10); s = s.replace(m[0], ''); }
    else {
      m = s.match(/(\d+)\s*刷/);
      if (m) { n = parseInt(m[1],10); s = s.replace(m[0], ''); }
      else {
        m = s.match(/([二三四五六七八九十])[訪刷]/);
        if (m) { n = CN[m[1]]; s = s.replace(m[0], ''); }
        else {
          m = s.match(/[初首]訪/);
          if (m) { n = 1; s = s.replace(m[0], ''); }
        }
      }
    }
  }
  s = s.replace(/\s+/g, ' ').trim();
  return [s, n, date];
}

const RULES = [
  ['麵屋雞金', t => t.includes('麵屋雞金')],
  ['勝王', t => t.includes('勝王')],
  ['湮鯱', t => t.includes('湮鯱')],
  ['王董牛肉麵', t => t.includes('王董')],
  ['鈞拉麵', t => t.includes('鈞拉麵')],
  ['双豚ラーメン', t => t.includes('双豚') || t.includes('雙豚')],
  ['木麒麟拉麵', t => t.includes('木麒麟')],
  ['麒麟創作麵坊', t => t.includes('麒麟創作')],
  ['仁王家(烹星)', t => t.includes('仁王家') || t.includes('烹星')],
  ['塩琉-重慶店', t => t.includes('塩琉') && t.includes('重慶')],
  ['塩琉 林森店', t => t.includes('塩琉')],
  ['隣tonari 拉麵', t => t.toLowerCase().includes('tonari')],
  ['豚人拉麵 台北漢口店', t => t.includes('豚人')],
  ['創作麵坊·鮭之大助-板橋', t => t.includes('鮭之大助')],
  ['五之神製作所', t => t.includes('五之神')],
  ['古流拉麵', t => t.includes('古流拉麵')],
  ['懸日拉麵', t => t.includes('懸日')],
  ['麵屋武藏-神山', t => t.includes('麵屋武藏') && t.includes('神山')],
  ['麵屋武藏-本店', t => t.includes('麵屋武藏')],
  ['鬼金棒', t => t.includes('鬼金棒')],
  ['旨燕', t => t.includes('旨燕')],
  ['墨洋拉麵', t => t.includes('墨洋')],
  ['麵屋鶴立', t => t.includes('鶴立')],
  ['CHILL RAMEN', t => t.toLowerCase().includes('chill ramen')],
  ['鷹流臺灣總店', t => t.includes('鷹流臺灣')],
  ['丸舢拉麵', t => t.includes('丸舢')],
  ['池音 雞白湯ラーメン', t => t.includes('池音')],
  ['隱家拉麵', t => t.startsWith('隱家')],
  ['道樂拉麵 大北店', t => t.includes('道樂') && t.includes('大北')],
  ['抱きしめ鯛', t => t.includes('抱きしめ鯛')],
  ['鶏Soba 座銀', t => t.includes('座銀')],
  ['魚堺', t => t.includes('魚堺')],
  ['麵屋德家', t => t.includes('麵屋德家')],
  ['桐生拉麵', t => t.includes('桐生')],
  ['柑橘Shinn', t => t.includes('柑橘Shinn')],
  ['二屋牡蠣拉麵', t => t.includes('二屋')],
  ['你回來啦拉麵', t => t.includes('你回來啦')],
  ['TakeOut Burger&Cafe', t => t.includes('TakeOut Burger')],
  ['KATSU 鑫', t => t.includes('KATSU')],
  ['THE·春日式料理', t => t.includes('THE') && t.includes('春') && (t.includes('長春') || t.includes('日式料理'))],
  ['合掌村', t => t.includes('合掌村')],
  ['BELLINI Pasta Pasta', t => t.includes('BELLINI')],
];

function canon(t) {
  for (const [name, f] of RULES) if (f(t)) return name;
  return null;
}

// 內文每行「品項 $價格 得分/5」（少數省略 /5，早期有 /4 換算成 5 分），只取拉麵：有麵、湯頭字樣的一定算，飯、炸物、飲料等配菜與總評不算
const SCORE = /(\d+(?:\.\d+)?)\s*[\/／]\s*([45])(?![\d.])/;
const BARE = /[$＄]\s*\d{2,4}\s+(\d(?:\.\d+)?)\s*$/;
const PRICE = /(?:NT\$|\$|＄)?\s*(\d{2,4})\s*(?:元|塊)?[\s,，、:：|｜\-－]*$/;
const NOODLE = /[麵麺湯]|豚骨|醬油|味噌|煮干|ラーメン|らーめん|そば|ソバ|soba|ramen|つけ|沾/i;
const SIDE = /飯|丼|餃|炸|唐揚|雞塊|小菜|配菜|沙拉|蛋|刈包|taco|牛舌|啤酒|飲|可樂|汽水|咖啡|甜點|布丁|冰|總分|總評|整體|環境|服務|CP/i;

function scores(cap) {
  const out = [];
  for (const line of (cap || '').split(/\r?\n/)) {
    let m = line.match(SCORE), at;
    if (m) at = m.index;
    else if ((m = line.match(BARE))) at = m.index + m[0].search(/\S+\s*$/);
    else continue;
    const s = Math.round(parseFloat(m[1]) * 5 / (+m[2] || 5) * 100) / 100;
    if (s > 5) continue;
    let head = line.slice(0, at).replace(/(?:得分|評分|分數)?[\s:：]*$/, '');
    const pm = head.match(PRICE);
    if (pm) head = head.slice(0, pm.index);
    const item = head.replace(/^\s*(?:\d+[.、)）]\s*)?[\-－—•・*#]*\s*/, '').replace(/[\s,，、:：|｜\-－]+$/, '');
    if (item.length > 30 || (!NOODLE.test(item) && SIDE.test(item))) continue;
    out.push({i: item, p: pm ? +pm[1] : null, s});
  }
  return out;
}

let CAPS = {};
try { CAPS = JSON.parse(fs.readFileSync(path.join(HERE, 'captions.json'), 'utf-8')); } catch {}

const rows = [];
const seenCodes = new Set();
const badLines = [];
const raw = fs.readFileSync(path.join(HERE, 'raw.txt'), 'utf-8').split('\n');
for (let line of raw) {
  line = line.replace(/\r$/, '');
  if (!line) continue;
  const parts = line.split('|');
  const code = parts[0], date0 = parts[1], flag = parts[2], nStr = parts[3];
  const shop = parts.slice(4).join('|');
  // 只收格式正確的貼文代碼與日期，避免奇怪內容進到網頁
  if (!/^[A-Za-z0-9_-]+$/.test(code) || !/^\d{4}\/\d{2}\/\d{2}$/.test(date0)) { badLines.push(line); continue; }
  if (seenCodes.has(code)) continue;
  seenCodes.add(code);
  let n = nStr ? parseInt(nStr, 10) : null;
  let date = date0;
  let s;
  [s, n, date] = clean(shop, n, date);
  if (!s) continue;
  rows.push({code, date, flag, n, t: s, r: scores(CAPS[code])});
}

const groups = new Map();
for (const r of rows) {
  const name = canon(r.t);
  const key = name || r.t;
  r.g = key;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}

const out = [];
const issues = [];
for (const [key, psOrig] of groups) {
  const ps = psOrig.slice().sort((a,b) => (a.date+a.code) < (b.date+b.code) ? -1 : 1);
  const tagged = ps.filter(p => p.n !== null);
  let count, extra, basis, latestTag, lastLabel, latest;
  if (tagged.length) {
    latest = tagged.reduce((a,b) => (a.date+a.code) >= (b.date+b.code) ? a : b);
    extra = ps.filter(p => p.n === null && (p.date+p.code) > (latest.date+latest.code)).length;
    count = latest.n + extra;
    basis = 'tag';
    let prev = null;
    for (const p of tagged) {
      if (prev !== null && p.n < prev.n) issues.push(`[tag decreases] ${key}: ${prev.date} ${prev.n} -> ${p.date} ${p.n}`);
      else if (prev !== null && p.n - prev.n > 1) issues.push(`[tag gap] ${key}: ${prev.date} ${prev.n} -> ${p.date} ${p.n}`);
      prev = p;
    }
    lastLabel = latest.t;
    latestTag = latest.n;
  } else {
    count = ps.length;
    extra = 0;
    basis = 'posts';
    lastLabel = ps[ps.length-1].t;
    latestTag = null;
  }
  const all = ps.flatMap(p => p.r);
  out.push({
    name: key,
    count, basis, extra, latestTag,
    last: ps[ps.length-1].date, title: lastLabel,
    avg: all.length ? Math.round(all.reduce((a, x) => a + x.s, 0) / all.length * 100) / 100 : null,
    bowls: all.length,
    posts: ps.slice().reverse().map(p => ({d:p.date, n:p.n, t:p.t, c:p.code, u:(p.flag==='*'), r:p.r})),
  });
}

out.sort((a,b) => a.last < b.last ? 1 : (a.last > b.last ? -1 : 0));

const newest = rows.reduce((m,r) => r.date > m ? r.date : m, rows[0].date);
const since = rows.reduce((m,r) => r.date < m ? r.date : m, rows[0].date);
const meta = {total: rows.length, shops: out.length, newest, since};
const data = JSON.stringify({meta, groups: out}).replace(/<\//g, '<\\/');

const tpl = fs.readFileSync(path.join(HERE, 'template.html'), 'utf-8');
const html = tpl.replace('/*DATA*/null', data);
fs.writeFileSync(path.join(HERE, 'index.html'), html);

console.log('rows', rows.length, 'groups', out.length, 'newest', newest);
const noCap = rows.filter(r => !(r.code in CAPS));
const noScore = rows.filter(r => r.code in CAPS && !r.r.length);
console.log(`captions ${rows.length - noCap.length}/${rows.length}, scored ${rows.filter(r => r.r.length).length}`);
if (noCap.length) console.log(`--- ${noCap.length} posts without caption: run node fetch-ig.js --captions ---`);
console.log('--- caption but no ramen score ---');
for (const r of noScore) console.log(r.date, r.code, r.t);
console.log('--- issues ---');
for (const l of badLines) console.log('[bad line skipped] ' + l);
for (const i of issues) console.log(i);
console.log('--- top shops ---');
for (const g of out.slice().sort((a,b) => b.count - a.count).slice(0,30)) {
  console.log(g.count, g.basis, g.extra ? `+${g.extra}` : '', g.name, g.last, g.posts.length, 'posts');
}
