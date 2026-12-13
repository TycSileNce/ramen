# 交接：拉麵食記自動更新

這份檔案給「接手執行的人或 agent」看，包括每天自動跑的排程，以及手動觸發。
實際步驟定義在 [.claude/skills/updateramen/SKILL.md](.claude/skills/updateramen/SKILL.md)；資料格式與規則見 [UPDATE.md](UPDATE.md)。

## 一句話說明

從公開 IG 帳號 `instagram.com/b820719` 抓新的拉麵貼文 → 加進 `raw.txt` / `captions.json` → 用 `build.js` 重建 `index.html` → commit 並 push 到 `origin/main`（GitHub：`TycSileNce/ramen`）。

## 怎麼觸發

| 方式 | 做法 |
|---|---|
| 每天自動 | 排程每天跑一次 Claude Code，prompt 填：`/updateramen 自動模式`（建議台灣時間 23:00，當天的貼文通常已發） |
| 手動（Claude Code） | 在此資料夾開 Claude Code，輸入 `/updateramen` |
| 手動（只更新不推） | 對 Claude 說「照 UPDATE.md 更新」，或自己跑 `node fetch-ig.js && node build.js` |

`/updateramen` 設了 `disable-model-invocation`，只能用斜線指令明確觸發，所以排程的 prompt 一定要以 `/updateramen` 開頭。

## 執行環境需求

- **Node.js 22 以上**（`fetch-ig.js` 用到內建的 `fetch` 與 `WebSocket`，不需要 `npm install`）。沒有 Node 時，重建可改用 `python build.py`，但抓取一定要用 Node。
- **Chromium 系瀏覽器**：Windows 預設找 Brave；Linux 會依序找 `brave-browser`、`chromium`、`google-chrome`。都沒有就設環境變數 `BRAVE_PATH`。
- **無桌面環境**（雲端／容器）：設 `HEADLESS=1`（Linux 沒有 `DISPLAY` 時會自動開啟）。
- **git push 權限**：環境要能 push 到 `TycSileNce/ramen` 的 `main`。
- 瀏覽器設定檔放在 `%LOCALAPPDATA%\ramen-brave-profile`（Linux：`~/ramen-brave-profile`），埠號 9333。

### 風險：IG 登入牆

IG 對沒登入、來自雲端機房 IP 的流量常常直接擋，或強制跳登入頁。

- **在本機（這台 Windows）排程跑**：最穩。Brave 設定檔會保留 cookie，被擋時手動登入一次就好。
- **在雲端跑**：設定檔每次都是新的，比較容易遇到結束碼 2。先手動在雲端環境跑幾次確認可行，再開排程。

## 結果判讀（給排程看的）

| 狀況 | 結束碼／訊息 | 處理 |
|---|---|---|
| 有新貼文 | 0，印出新增的行 | 重建 → commit → push |
| 沒有新貼文 | 0，「沒有新貼文」 | 結束，不 commit（正常情況，大多數天都是這樣） |
| 沒碰到已知貼文 | 0，警告 | 照常 commit，回報裡註明可能不完整 |
| 被登入牆擋住 | 2 | 不 commit；回報「需要人工在 Brave 登入 IG」 |
| 其他錯誤 | 1 | 不 commit，回報錯誤訊息 |
| push 被拒 | — | 不 force push，回報 |

自動模式不會改 `build.*` 的 `RULES`（店名合併規則），只會在回報裡提出建議，等人工決定。

## Git 上的檔案

| 檔案 | 進版控 | 說明 |
|---|---|---|
| `index.html` | ✅ | 產出的查詢頁（GitHub Pages 用） |
| `raw.txt` | ✅ | 貼文快照；**下次執行用前 15 行判斷哪些已收錄**，一定要推 |
| `captions.json` | ✅ | 貼文內文，算平均分數用 |
| `template.html` | ✅ | 查詢頁範本 |
| `build.js` / `build.py` | ✅ | 重建腳本（兩者等價，優先用 Node 版） |
| `fetch-ig.js` | ✅ | 抓取腳本 |
| `UPDATE.md` / `HANDOFF.md` | ✅ | 說明文件 |
| `.claude/skills/updateramen/` | ✅ | `/updateramen` 指令定義，排程靠它 |
| `.claude/settings.local.json` | ❌ | 個人設定，已列入 `.gitignore` |

每次自動更新只 commit `index.html`、`raw.txt`、`captions.json`；程式和文件的修改要人工另外 commit。
