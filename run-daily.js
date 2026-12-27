// 每日自動更新（給 Windows 工作排程器用，不需要 Claude）：
// git pull → node fetch-ig.js → node build.js → commit（index.html、raw.txt、captions.json）→ push
// 手動執行：node run-daily.js；紀錄寫在 logs/daily.log
// 出現第一次去的店時，另外寫進 logs/待加入GoogleMaps.md（附搜尋連結）並跳 Windows 通知，由使用者自己點開存進清單
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const HERE = __dirname;
const LOG_DIR = path.join(HERE, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });
const LOG = path.join(LOG_DIR, 'daily.log');

const log = msg => {
  const line = `[${new Date().toLocaleString('zh-TW', { hour12: false })}] ${msg}`;
  console.log(line);
  fs.appendFileSync(LOG, line + '\n');
};

const run = (cmd, args, timeout = 120000) => {
  const r = spawnSync(cmd, args, { cwd: HERE, encoding: 'utf8', timeout });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  if (out) fs.appendFileSync(LOG, out + '\n');
  return { code: r.status ?? (r.error ? -1 : 0), out };
};

const codes = () => fs.readFileSync(path.join(HERE, 'raw.txt'), 'utf8')
  .split(/\r?\n/).filter(Boolean).map(l => l.split('|'));

// index.html 裡（店名規則合併後）的店家：店名 → 有沒有拉麵品項
const shopsInPage = () => {
  const m = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').match(/^const DATA = (.*?);?\s*$/m);
  return new Map(JSON.parse(m[1]).groups.map(g => [g.name, g.posts.some(p => p.r.length)]));
};

const mapsUrl = name => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name);

// 點通知會直接開 Google Maps。店名來自 IG 貼文，用環境變數傳，不拼進 PowerShell 指令
function notify(name, url) {
  if (process.platform !== 'win32') return;
  const ps = `
$ErrorActionPreference = 'Stop'
[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
$e = { param($t) [Security.SecurityElement]::Escape($t) }
$x = New-Object Windows.Data.Xml.Dom.XmlDocument
$x.LoadXml('<toast activationType="protocol" launch="' + (& $e $env:TOAST_URL) + '"><visual><binding template="ToastGeneric"><text>' + (& $e $env:TOAST_TITLE) + '</text><text>' + (& $e $env:TOAST_BODY) + '</text></binding></visual></toast>')
$id = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
$n = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id)
if ("$($n.Setting)" -ne 'Enabled') { exit 3 }
$n.Show((New-Object Windows.UI.Notifications.ToastNotification $x))`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], {
    encoding: 'utf8', timeout: 30000, windowsHide: true,
    env: { ...process.env, TOAST_URL: url, TOAST_TITLE: '新拉麵店：' + name, TOAST_BODY: '點這裡開 Google Maps，存進清單' },
  });
  if (r.status === 3) log('Windows 通知是關閉的，沒有跳通知（設定 → 系統 → 通知；待加入清單已寫入）');
  else if (r.status !== 0) log('通知沒有跳出來（待加入清單已寫入）');
}

// 失敗不影響食記更新
function queueNewShops(old) {
  try {
    const fresh = [...shopsInPage()].filter(([name]) => !old.has(name));
    if (!fresh.length) return;
    const file = path.join(LOG_DIR, '待加入GoogleMaps.md');
    if (!fs.existsSync(file)) fs.writeFileSync(file, '# 待加入 Google Maps 清單\n\n點連結、確認分店、按「儲存」，存好後把 [ ] 改成 [x] 或刪掉該行。\n\n');
    const day = new Date().toLocaleDateString('zh-TW');
    for (const [name, ramen] of fresh) {
      const label = name.replace(/[\[\]\\]/g, ' ');
      fs.appendFileSync(file, `- [ ] ${day} [${label}](${mapsUrl(name)})${ramen ? '' : '（沒有拉麵品項，可能不是拉麵店）'}\n`);
      log('新店待加入 Google Maps：' + name);
      if (ramen) notify(name, mapsUrl(name));
    }
  } catch (e) {
    log('待加入清單更新失敗：' + e.message);
  }
}

function main() {
  log('開始');

  if (run('git', ['pull', '--ff-only', 'origin', 'main']).code !== 0) return fail('git pull 失敗，停止');

  const before = new Set(codes().map(f => f[0]));
  const f = run(process.execPath, ['fetch-ig.js'], 300000);
  if (f.code === 2) return fail('今天被 IG 擋下，沒有更新');
  if (f.code !== 0) return fail('fetch-ig.js 失敗：' + f.out.split('\n').pop());

  const added = codes().filter(x => !before.has(x[0]));
  if (!added.length) { log('沒有新貼文'); return 0; }

  let oldShops = null;
  try { oldShops = shopsInPage(); } catch (e) { log('讀不到舊的店家清單，這次不列新店：' + e.message); }
  const b = run(process.execPath, ['build.js']);
  if (b.code !== 0) return fail('build.js 失敗');
  if (oldShops) queueNewShops(oldShops);

  run('git', ['add', 'index.html', 'raw.txt', 'captions.json']);
  if (run('git', ['diff', '--cached', '--quiet']).code === 0) { log('檔案沒有變動，不 commit'); return 0; }

  const shops = [...new Set(added.map(x => x[4]))].join('、');
  const msg = `更新拉麵食記：新增 ${added.length} 篇（${shops}）`;
  if (run('git', ['commit', '-m', msg, '--', 'index.html', 'raw.txt', 'captions.json']).code !== 0) return fail('git commit 失敗');
  if (run('git', ['push', 'origin', 'main']).code !== 0) return fail('git push 失敗（不會 force push，請手動處理）');

  log('完成：' + msg);
  return 0;
}

function fail(msg) {
  log('失敗：' + msg);
  return 1;
}

if (require.main === module) process.exitCode = main();
else module.exports = { shopsInPage, queueNewShops };
