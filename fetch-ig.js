// 用 Brave（遠端偵錯）抓 IG 新貼文，加到 raw.txt 最前面。
// 不需登入：遇到登入方塊會嘗試關閉後繼續；關不掉才需要在開啟的 Brave 視窗登入 instagram.com。
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const HERE = __dirname;
const RAW = path.join(HERE, 'raw.txt');
const CAPS = path.join(HERE, 'captions.json');
// --captions：不抓新貼文，改補抓 raw.txt 裡還沒有內文的貼文（每次最多 BATCH 篇）
const BACKFILL = process.argv.includes('--captions');
const BATCH = 60;
const IG = 'https://www.instagram.com/b820719/';
const PORT = 9333;
const BASE = `http://127.0.0.1:${PORT}`;
const PROFILE = path.join(process.env.LOCALAPPDATA || os.homedir(), 'ramen-brave-profile');
const BRAVE = [
  process.env.BRAVE_PATH,
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  path.join(process.env.LOCALAPPDATA || '', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
  // Linux / 雲端環境：沒有 Brave 時改用任何 Chromium 系瀏覽器
  '/usr/bin/brave-browser', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
].find(p => p && fs.existsSync(p));
// HEADLESS=1：無視窗執行（沒有桌面的排程環境用）
const HEADLESS = process.env.HEADLESS === '1' || (process.platform !== 'win32' && !process.env.DISPLAY);
// 只有以 root 執行時才關掉瀏覽器沙箱（Chromium 在 root 下不關沙箱會啟動失敗）；建議改用一般帳號執行
const IS_ROOT = typeof process.getuid === 'function' && process.getuid() === 0;
// 內文裡的 @帳號（朋友、店家）不存進公開的 captions.json
const scrub = t => String(t || '').replace(/@[A-Za-z0-9_.]+/g, '@***').replace(/(instagram\.com\/[^\s?]*)\?\S*/g, '$1');
let browser = null; // 這次執行自己開的瀏覽器

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function up() {
  try { return (await fetch(BASE + '/json/version')).ok; } catch { return false; }
}

async function ensureBrave() {
  // 埠上已經有東西在聽：不知道是誰開的（可能是別的瀏覽器或上次沒關的），不要接上去
  if (await up()) throw new Error(`埠 ${PORT} 已被占用，請先關掉用這個埠開著的瀏覽器再執行`);
  if (!BRAVE) throw new Error('找不到 Brave／Chromium，請用環境變數 BRAVE_PATH 指定瀏覽器路徑');
  // 偵錯埠只綁本機
  const args = [`--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${PROFILE}`, '--no-first-run'];
  if (HEADLESS) args.push('--headless=new', '--disable-gpu', '--lang=zh-TW');
  if (IS_ROOT) args.push('--no-sandbox');
  browser = spawn(BRAVE, args, { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    if (await up()) return;
  }
  throw new Error(`Brave 已啟動但連不上遠端偵錯埠 ${PORT}`);
}

// 結束時一定關掉自己開的瀏覽器，偵錯埠才不會一直開著
async function closeBrave() {
  if (!browser) return;
  try {
    const v = await (await fetch(BASE + '/json/version')).json();
    const b = cdp(v.webSocketDebuggerUrl);
    await b.opened;
    await Promise.race([b.send('Browser.close'), sleep(3000)]);
    b.close();
  } catch {}
  for (let i = 0; i < 10 && browser.exitCode === null; i++) await sleep(300);
  if (browser.exitCode === null) try { browser.kill(); } catch {}
  browser = null;
}

function loginHint() {
  const exe = BRAVE || 'brave';
  return `如果要登入，請關掉這個視窗後，用一般模式開同一個設定檔（不開偵錯埠）登入 instagram.com：\n  "${exe}" --user-data-dir="${PROFILE}"\n登入後關掉瀏覽器再執行。雲端環境請不要登入。`;
}

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let id = 0;
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    const p = m.id && pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
  };
  const opened = new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const send = (method, params = {}) => new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  return { opened, send, close: () => ws.close() };
}

// 在 IG 頁面內執行：往下捲到遇到已知貼文為止，回傳 raw.txt 格式的行（與 UPDATE.md 的抓取 JavaScript 相同）
async function scrape(KNOWN) {
  // 未登入時 IG 會跳出登入方塊，找關閉鈕點掉，再補一個 Escape
  const dismiss = () => {
    let closed = 0;
    document.querySelectorAll('[role="dialog"] svg[aria-label="Close"], [role="dialog"] svg[aria-label="關閉"]').forEach(svg => {
      const btn = svg.closest('button,[role="button"]') || svg.parentElement;
      btn.click();
      closed++;
    });
    document.querySelectorAll('[role="dialog"] button, [role="dialog"] [role="button"]').forEach(b => {
      if (/^(Not now|稍後再說|以後再說)$/.test(b.textContent.trim())) { b.click(); closed++; }
    });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.style.overflow = '';
    return closed;
  };
  let dismissed = 0;
  for (let i = 0; i < 40 && !document.querySelector('a[href*="/p/"],a[href*="/reel/"]'); i++) {
    dismissed += dismiss();
    await new Promise(r => setTimeout(r, 500));
  }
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
  for (let i = 0; i < 80; i++) {
    dismissed += dismiss();
    collect();
    if (knownSeen() >= 3) break;
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise(r => setTimeout(r, 1800));
  }
  collect();
  const out = [];
  const caps = {};
  let hit = 0;
  // 未登入時圖片 alt 只有「Photo by ...」，改從貼文頁的 og:title 取內文
  const caption = async code => {
    const h = await (await fetch(`/p/${code}/`)).text();
    const m = h.match(/<meta property="og:title" content="([^"]*)"/);
    if (!m) return '';
    const ta = document.createElement('textarea');
    ta.innerHTML = m[1];
    const c = ta.value.match(/:\s*"([\s\S]*)"\s*$/);
    return c ? c[1] : '';
  };
  for (let [code, alt] of seen) {
    if (KNOWN.includes(code)) { if (++hit >= 3) break; continue; }
    if (!/^[A-Za-z0-9_-]+$/.test(code)) continue;
    if (!alt || /^Photo (shared )?by /.test(alt)) alt = await caption(code);
    caps[code] = alt;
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
  return { lines: out, caps, total: seen.size, hit, dismissed };
}

// 在 IG 頁面內執行：補抓指定貼文的完整內文（品項、價格、得分在內文裡）
async function captions(codes) {
  const caps = {};
  for (const code of codes) {
    const h = await (await fetch(`/p/${code}/`)).text();
    const m = h.match(/<meta property="og:title" content="([^"]*)"/);
    if (m) {
      const ta = document.createElement('textarea');
      ta.innerHTML = m[1];
      const c = ta.value.match(/:\s*"([\s\S]*)"\s*$/);
      if (c) caps[code] = c[1];
    }
    await new Promise(r => setTimeout(r, 1500));
  }
  return caps;
}

function loadCaps() {
  try { return JSON.parse(fs.readFileSync(CAPS, 'utf8')); } catch { return {}; }
}

function saveCaps(caps) {
  for (const k of Object.keys(caps)) caps[k] = scrub(caps[k]);
  fs.writeFileSync(CAPS, JSON.stringify(caps, null, 1) + '\n');
}

(async () => {
  const text = fs.readFileSync(RAW, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const known = text.split(/\r?\n/).filter(Boolean).slice(0, 15).map(l => l.split('|')[0]);

  await ensureBrave();
  const tab = await (await fetch(`${BASE}/json/new?${IG}`, { method: 'PUT' })).json();
  const c = cdp(tab.webSocketDebuggerUrl);
  await c.opened;

  // 等新分頁載入完成，否則會出現 Cannot find default execution context
  for (let i = 0; ; i++) {
    try {
      const s = await c.send('Runtime.evaluate', { expression: 'location.href + " " + document.readyState', returnByValue: true });
      if (s.result.value.startsWith('https://www.instagram.com/') && s.result.value.endsWith('complete')) break;
    } catch (e) {
      if (i >= 60) throw e;
    }
    if (i >= 60) throw new Error('IG 頁面載入逾時');
    await sleep(500);
  }

  if (BACKFILL) {
    const caps = loadCaps();
    const todo = text.split(/\r?\n/).filter(Boolean).map(l => l.split('|')[0]).filter(k => !(k in caps));
    const batch = todo.slice(0, BATCH);
    const r = batch.length && await c.send('Runtime.evaluate', {
      expression: `(${captions})(${JSON.stringify(batch)})`,
      awaitPromise: true,
      returnByValue: true,
    });
    c.close();
    await closeBrave();
    if (r && r.exceptionDetails) throw new Error('抓取失敗：' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    const got = r ? r.result.value : {};
    Object.assign(caps, got);
    saveCaps(caps);
    const left = todo.length - Object.keys(got).length;
    console.log(`補抓內文 ${Object.keys(got).length}/${batch.length} 篇，還剩 ${left} 篇${left ? '，請再執行一次' : ''}`);
    return;
  }

  const r = await c.send('Runtime.evaluate', {
    expression: `(${scrape})(${JSON.stringify(known)})`,
    awaitPromise: true,
    returnByValue: true,
  });
  c.close();
  await closeBrave();
  if (r.exceptionDetails) throw new Error('抓取失敗：' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));

  const { lines, caps, total, hit, dismissed } = r.result.value;
  if (dismissed) console.error(`已關閉登入方塊 ${dismissed} 次`);
  if (total === 0) {
    console.error('頁面上找不到任何貼文：登入方塊關不掉或被 IG 擋下。\n' + loginHint());
    process.exit(2);
  }
  if (hit === 0) console.error('警告：沒有碰到已知貼文，新貼文可能超過一次能捲動的範圍，結果可能不完整。');

  // 店名欄來自貼文第一行，也可能有 @帳號，一樣換成 @***
  const clean = lines.map(scrub);
  const add = clean.filter(l => l.split('|')[4]);
  const skipped = clean.filter(l => !l.split('|')[4]);
  if (skipped.length) console.log('略過（店名空白）：\n' + skipped.join('\n'));
  if (!add.length) {
    console.log('沒有新貼文');
    return;
  }
  fs.writeFileSync(RAW, add.join(eol) + eol + text);
  saveCaps(Object.assign(loadCaps(), caps));
  console.log(`新增 ${add.length} 篇：\n` + add.join('\n'));
})().catch(async e => {
  await closeBrave();
  console.error(e.message);
  process.exit(1);
});
