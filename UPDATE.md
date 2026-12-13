# 更新拉麵食記查詢頁

用途：從 IG（instagram.com/b820719）補抓新貼文，重新產生 `index.html`。
使用方式：在 VS Code 用 Claude Code 開啟這個資料夾，對 Claude 說「照 UPDATE.md 更新」。
若要更新後順便 commit 並 push（`index.html`、`raw.txt`、`captions.json`）到 GitHub，改輸入 `/updateramen`（定義在 `.claude/skills/updateramen/SKILL.md`；每天自動執行的設定見 [HANDOFF.md](HANDOFF.md)）。它改用 Brave：`fetch-ig.js` 以遠端偵錯模式開啟 Brave（獨立設定檔，跑完會自動關掉），不需登入，遇到登入方塊會自動關閉；關不掉時腳本會印出如何以一般模式開同一個設定檔登入（建議不要登入）。`captions.json` 存檔時會把內文裡的 @帳號換成 `@***`。

## 資料夾內容

| 檔案 | 說明 |
|---|---|
| `raw.txt` | 貼文快照，一行一篇：`貼文代碼\|吃的日期\|旗標\|訪次\|店名`。旗標 `*` 表示貼文開頭沒日期，以發文日當吃的日期 |
| `captions.json` | 貼文完整內文（`{貼文代碼: 內文}`），用來算每間店的拉麵平均分數（內文每行 `品項 $價格 分數/5`，只算拉麵）。`node fetch-ig.js` 抓新貼文時會一起存；舊貼文缺內文時執行 `node fetch-ig.js --captions` 補抓（每次 60 篇） |
| `build.py` | 讀 `raw.txt`、依店名規則合併、計算訪次，輸出 `index.html` |
| `template.html` | 查詢頁範本，資料嵌入由 `build.py` 處理 |
| `index.html` | 產出的查詢頁，直接用瀏覽器開啟 |

## 給 Claude 的步驟

需要 Claude in Chrome（用使用者自己的 Chrome）。若連不上，告訴使用者請先開 Chrome 並啟用擴充功能，不要用其他方式繞過。

1. **取得已知代碼**：讀 `raw.txt` 最前面 15 行的貼文代碼（第一欄），作為 `KNOWN`。
2. **開啟 IG**：用 Chrome 開新分頁到 `https://www.instagram.com/b820719/`，結束後關閉自己開的分頁。
3. **抓新貼文**：在該分頁執行下面的 JavaScript（先把 `KNOWN` 換成步驟 1 的代碼）。它會往下捲到遇到已知貼文為止，輸出尚未收錄的貼文，格式與 `raw.txt` 相同。輸出如果被截斷，就把 `KNOWN` 設成最新代碼，分批再抓。
4. **寫入**：把輸出的行加到 `raw.txt` 最前面。重複的代碼 `build.py` 會自動略過。
   - 店名欄是空的（例如只有照片沒有文字）可以不加。
   - 開頭只有日期、店名在第二行的貼文，腳本已處理。
5. **重建**：在此資料夾執行 `python build.py`（沒有 `python` 就用 `python3`）。
6. **檢查並回報**，用一兩句話說明：
   - 新增幾篇、哪幾間店（含日期與訪次）。
   - 輸出裡 `issues` 若有新的項目（訪次倒退、跳號）就列出來。
   - 新增貼文如果是新寫法的老店（沒被合併進原本的店），建議在 `build.py` 的 `RULES` 加一條規則，先問使用者再改。
7. 結束時說明 `index.html` 已更新。

## 抓取用 JavaScript

```js
(async () => {
  const KNOWN = [/* 'De0fq0QGONO', ... 步驟 1 的 15 個代碼 */];
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const pad = x => String(x).padStart(2, '0');
  const dec = c => { let id = 0n; for (const ch of c) id = id * 64n + BigInt(A.indexOf(ch)); return new Date(Number(id >> 23n) + 1314220021721); };
  const tp = d => { const t = new Date(d.getTime() + 8 * 3600e3); return t.getUTCFullYear() + '/' + pad(t.getUTCMonth() + 1) + '/' + pad(t.getUTCDate()); };
  const seen = new Map();
  const collect = () => document.querySelectorAll('a[href*="/p/"],a[href*="/reel/"]').forEach(a => {
    const m = a.getAttribute('href').match(/\/(?:p|reel)\/([^\/]+)/);
    if (m && !seen.has(m[1])) seen.set(m[1], a.querySelector('img')?.alt || '');
  });
  const knownSeen = () => [...seen.keys()].filter(k => KNOWN.includes(k)).length;
  for (let i = 0; i < 40; i++) {
    collect();
    if (knownSeen() >= 3) break;
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise(r => setTimeout(r, 1800));
  }
  collect();
  const out = [];
  let hit = 0;
  for (const [code, alt] of seen) {
    if (KNOWN.includes(code)) { if (++hit >= 3) break; continue; }
    const post = tp(dec(code));
    const ls = alt.split('\n');
    let first = (ls[0] || '').trim();
    if (/^(\d{8}|\d{4}\/\d{1,2}\/\d{1,2})$/.test(first) && ls[1]) first += ' ' + ls[1].trim();
    let rest = first, dates = [], m;
    while ((m = rest.match(/^[\s、,，]*(?:(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})|(\d{4})(\d{2})(\d{2}))(?!\d)/))) {
      dates.push(m[1] ? m[1] + '/' + pad(m[2]) + '/' + pad(m[3]) : m[4] + '/' + m[5] + '/' + m[6]);
      rest = rest.slice(m[0].length);
    }
    rest = rest.trim();
    let n = '';
    const mv = rest.match(/(\d+)\s*訪/);
    if (mv) { n = mv[1]; rest = rest.replace(mv[0], ' '); }
    const shop = rest.replace(/\s+/g, ' ').replace(/^[\s、,，\-－—]+|[\s、,，\-－—]+$/g, '').trim();
    const date = dates.length ? dates.slice().sort().slice(-1)[0] : post;
    out.push([code, date, dates.length ? '' : '*', n, shop].join('|'));
  }
  return out.join('\n');
})()
```

## 規則備忘

- 訪次以貼文標示為準：標過「N訪」「N刷」「二訪」「初訪」的店，取最新標示；最新標示之後沒標的貼文，每篇加 1。
- 從沒標過訪次的店，以貼文篇數推算。
- 下次貼文標題格式：`{日期} {店名} {幾訪}`，例如 `2026/10/22 双豚ラーメン 8訪`。
- 只收 2020 年起的貼文；2014 到 2019 年的貼文是日常生活，沒收。
