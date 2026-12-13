---
name: updateramen
description: 從 IG 抓新拉麵貼文、重建 index.html，然後 commit 並 push（index.html、raw.txt、captions.json）到 GitHub。使用者輸入 /updateramen 或排程自動執行時使用。
disable-model-invocation: true
---

# /updateramen

一次完成：抓新貼文 → 重建 `index.html` → commit → push。

**自動模式**：由排程觸發（無人值守）時，任何需要問使用者的地方都不要停下來等：不改 `RULES`，只把建議寫進回報；遇到錯誤就回報並結束，不 commit。詳見 [HANDOFF.md](../../../HANDOFF.md)。

**開始前**：先執行 `git pull --ff-only origin main`，確保 `raw.txt` 是最新的（排程環境每次可能是新的 clone，也可能落後）。pull 失敗就回報並停止。

## 1. 抓資料並重建

用 Brave 瀏覽器抓資料，不使用 Claude in Chrome。

1. **抓新貼文**：在專案根目錄執行 `node fetch-ig.js`（timeout 設 300000）。它會以遠端偵錯模式開啟 Brave（獨立設定檔，埠 9333），到 IG 頁面跑抓取 JavaScript，把新貼文直接加到 `raw.txt` 最前面，並印出新增的行。
   - 不需要登入 IG（帳號是公開的）。腳本遇到登入方塊會自動點關閉／按 Escape 後繼續，並印出「已關閉登入方塊 N 次」。
   - 結束碼 2（頁面上抓不到任何貼文，登入方塊關不掉）：停下來請使用者在開啟的 Brave 視窗登入 instagram.com，登入後再執行 `/updateramen`。不要往下 commit。
   - 結束碼 1（其他錯誤）：回報錯誤訊息後停止，不要繞過，也不要 commit。
   - 印出「沒有新貼文」：回報後結束，不要重建、不要 commit。
   - 印出「沒有碰到已知貼文」的警告：照常往下做，但在回報裡提醒結果可能不完整。
   - 新貼文的完整內文會存進 `captions.json`（算平均分數用）。
2. **重建**：執行 `node build.js`；沒有 `node` 就用 `python build.py`（或 `python3`）。
3. **檢查**：照 [UPDATE.md](../../../UPDATE.md) 步驟 6 檢查 `issues` 與店名合併。需要改 `build.py`／`build.js` 的 `RULES` 時先問使用者；這不影響下面的 commit 流程。

## 2. Commit（index.html、raw.txt、captions.json）

```
git add index.html raw.txt captions.json
git commit -m "更新拉麵食記：新增 N 篇（店名1、店名2…）" -- index.html raw.txt captions.json
```

- 只 stage、只 commit 這三個資料檔。`raw.txt` 與 `captions.json` 是下次執行判斷「哪些貼文已收錄」的依據，一定要一起推上去，否則排程環境下次會重抓或漏抓。
- `build.*`、`fetch-ig.js`、`UPDATE.md`、`HANDOFF.md` 等程式／文件即使有變動也不要加進去。
- `git diff --cached --quiet` 為真（內容沒變）就跳過 commit 和 push，並告知使用者。
- commit 訊息最後照系統提示加上 Co-Authored-By 那一行。

## 3. Push

```
git push origin main
```

- 如果 `main` 還沒有 upstream，改用 `git push -u origin main`。
- push 失敗（例如遠端有新 commit 被拒）就回報錯誤訊息，不要 force push。

## 4. 回報

一兩句話說明：新增幾篇、哪幾間店（含日期與訪次）、`issues` 若有新項目就列出、commit 的 hash，以及已 push 到 `origin/main`。
