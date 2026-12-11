# 客服月報星圖

Three.js 互動式客服月報。拖曳旋轉、滾輪或雙指縮放，點星球或右側列表逐層展開分類。星圖最多顯示當層件數最高的 60 類，列表保留全部。每顆星球代表一個分類，件數以右側數字為準。

## 本機預覽

使用 Node.js 24。解壓縮後，在這個資料夾執行：

```bash
npm ci
npm run dev
```

開啟終端顯示的網址。預設提供兩個示範月份，畫面有標記「示範資料」，毋須 Google 憑證。沒有 WebGL 時仍可操作右側分類列表。

## 接上 Google Drive

1. 啟用 Google Drive API。準備能下載指定資料夾內 Excel 的身分。正式使用建議由公司建立專用服務帳戶，再將指定 Drive 資料夾以檢視者權限分享給服務帳戶的電子郵件。若公司的共用規則不允許服務帳戶，可請管理員設定受管 OAuth 身分。
2. 本機複製 `.env.example` 為 `.env.local`。Vercel 則在 Project Settings 的 Environment Variables 填寫相同變數。憑證僅放伺服器端。
3. `DRIVE_FOLDER_ID` 填共用資料夾網址中 `folders/` 後面的 ID。若留空，程式只提供示範資料。
4. 設定 `APP_USERNAME`（請用英數，無冒號）及足夠長的隨機 `APP_PASSWORD`。目前使用獨立的月報帳密與 HTTPS，登入憑證只留在目前頁面記憶體，重新整理時需再次登入。多人正式使用可以改接既有平台的登入與授權。
5. 將服務帳戶 JSON 壓成一行，填入 `GOOGLE_SERVICE_ACCOUNT_JSON`。若已有透過授權流程取得的 Drive 唯讀 OAuth refresh token，也可填 `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`、`GOOGLE_REFRESH_TOKEN`。後者使用既有的 refresh token，這份程式沒有提供 Google OAuth 回呼路由。Google OAuth 測試憑證需留意有效期限，正式上線優先用公司管理的專用身分。
6. `REPORT_SHEET_NAME` 可指定統計工作表名稱。同一活頁簿有多份相同欄位的表時務必填寫此值。

程式依年份目錄（例如「2026年客服叫修資料」）及 `ibonALLCASE_YYYYMM-版本.xlsx` 列出可用月份。同月找到多份就提示整理檔案。選月份時只讀該份 Excel，沿用其中分類 1～4 和計數，忽略用來對帳的小計列及總計列。支援已展開且以四欄呈現的統計表。若 Excel 只顯示折疊小計，請先展開並儲存，或提供有四層分類的靜態統計工作表。首度連線時請對照實際月報，確認欄位與總計。

## 日後部署到 Vercel

1. 將本資料夾放入 David 或公司管理的 Git 儲存庫，再從 Vercel 匯入。Root Directory 選包含此 README 的位置。
2. Framework 選 **Vite**，Node.js 選 **24.x**，使用專案內附的 `vercel.json`。瀏覽器端建置輸出在 `dist`，`api/report.js` 則由 Vercel 作為後端函式執行。
3. 設定上述環境變數後部署。用實際帳密選一個有月報的月份，核對總件數，再把網址放進協作平台。若要在原平台右側直接載入，需依原平台的整合方式接入，這個專案目前是獨立頁面。

日常只要把新月報上傳到對應的年份資料夾，打開頁面即可選取。原始 Excel 及統計結果不另外存檔。
