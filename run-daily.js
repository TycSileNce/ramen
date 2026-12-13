// 每日自動更新（給 Windows 工作排程器用，不需要 Claude）：
// git pull → node fetch-ig.js → node build.js → commit（index.html、raw.txt、captions.json）→ push
// 手動執行：node run-daily.js；紀錄寫在 logs/daily.log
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

function main() {
  log('開始');

  if (run('git', ['pull', '--ff-only', 'origin', 'main']).code !== 0) return fail('git pull 失敗，停止');

  const before = new Set(codes().map(f => f[0]));
  const f = run(process.execPath, ['fetch-ig.js'], 300000);
  if (f.code === 2) return fail('今天被 IG 擋下，沒有更新');
  if (f.code !== 0) return fail('fetch-ig.js 失敗：' + f.out.split('\n').pop());

  const added = codes().filter(x => !before.has(x[0]));
  if (!added.length) { log('沒有新貼文'); return 0; }

  const b = run(process.execPath, ['build.js']);
  if (b.code !== 0) return fail('build.js 失敗');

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

process.exitCode = main();
