# 幻片

明信片交換的收寄回報工具（PTT、IG、Threads 等任何社群都能用）：主揪開團、片友報名自動拿編號、配對雙方互看地址、收寄總表。
彼此只看得到 ID，email 和地址不公開。

規劃文件：[明信片交換網頁工具：流程規劃](https://claude.ai/artifact/DRFuKA6W44DYVsEKgiFy4v)

## 進度

| 階段 | 內容 | 狀態 |
| --- | --- | --- |
| 1 | 登入、ID 與地址、建立計畫、報名、總表 | 完成 |
| 2 | 寄出／收到回報、拍照上傳、批次勾選 | 完成 |
| 2.5 | 加到裝置主畫面（PWA） | 完成 |
| 3 | email 通知（報名、寄出、收到；可在個人資料關掉） | 完成 |
| 4 | 自動提醒（每天早上 9 點）、延期、可能遺失 | 完成 |
| 5 | 收片相簿、複製 PTT 收寄回報文字、計畫完成標示 | 本版 |

## 兩種模式

- **展示模式**：沒有設定 Firebase（或網址加 `?demo=1`）時自動啟用。資料只存在這台瀏覽器，上方有黃色提示條，可以「換一個身分」模擬主揪和片友。
- **正式模式**：設定好下面四個環境變數後啟用，資料存在 Firebase。

## 第一次上線要做的設定

### 1. Firebase（免費的 Spark 方案就夠，不用綁信用卡）

1. 到 [Firebase console](https://console.firebase.google.com/) 新增專案（名稱例如 `huanpian`，Google Analytics 可以關掉）。
2. 左邊「Build → Authentication」→ 開始使用 → 「Sign-in method」開啟 **電子郵件/密碼** 和 **Google**。
3. 「Build → Firestore Database」→ 建立資料庫 → 位置選 `asia-east1 (台灣)` → 選「正式版模式」。
4. Firestore 的「規則」分頁：把本 repo 的 `firestore.rules` 全部貼上，按「發布」。
5. 專案設定（齒輪）→「一般」→ 下方「你的應用程式」按 `</>` 新增網頁應用程式，複製 `apiKey`、`authDomain`、`projectId`、`appId` 四個值。
6. 網站上線後：Authentication →「設定」→「授權網域」加入 Vercel 網址（例如 `huanpian.vercel.app`）。

### 2. Vercel

1. [Vercel](https://vercel.com/new) 匯入這個 repo，Framework 選 Vite（會自動偵測）。
2. Settings → Environment Variables，新增下面四個，**Production 和 Preview 都要勾**：
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`：填**正式網址的網域**（例如 `huanpian.vercel.app`），不要填 `xxx.firebaseapp.com`。`vercel.json` 已經把 `/__/*` 轉到 Firebase，手機 Safari 用 Google 登入才不會跳到別的網域而失敗。
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
3. 改完環境變數要「Redeploy」才會生效。
4. Google Cloud console →「API 和服務」→「憑證」→ Firebase 自動建立的「Web client」→「已授權的重新導向 URI」加上 `https://<正式網域>/__/auth/handler`，不然 Google 登入會出現 `redirect_uri_mismatch`。換網域時這三處（authDomain、授權網域、重新導向 URI）要一起改。

### 3. 寄 email（第 3 階段起需要）

寄信用 [Resend](https://resend.com)（免費方案每月 3,000 封、每天 100 封）。**一定要有自己的網域**才能寄給別人。

1. 買一個網域（例如在 Cloudflare、GoDaddy、Gandi），或用你已經有的。
2. Resend 註冊 →「Domains」→「Add Domain」填網域 → 照畫面把幾筆 DNS 紀錄加到買網域的地方 → 等它變成 Verified。
3. Resend →「API Keys」→「Create API Key」（權限選 Sending access）→ 複製。
4. Firebase 專案設定（齒輪）→「服務帳戶」→「產生新的私密金鑰」→ 下載一個 JSON 檔。**這個檔案等於管理員鑰匙，不要傳給任何人、不要放進 GitHub。**
5. Vercel → Settings → Environment Variables，新增下面幾個，**Production 和 Preview 都要勾**：
   - `RESEND_API_KEY`：第 3 步的金鑰
   - `MAIL_FROM`：寄件人，例如 `幻片 <notify@你的網域>`
   - `FIREBASE_SERVICE_ACCOUNT`：第 4 步 JSON 檔的**全部內容**（用記事本打開、全選、複製貼上）
   - `SITE_URL`（選填）：正式網址，例如 `https://huanpian.vercel.app`，信裡的連結會用它
   - `CRON_SECRET`：自己打一串 20 個字以上的亂碼（英文數字），每天自動提醒要用；Vercel 會自動帶給 `/api/cron`
6. Redeploy。

每天台灣時間早上 9 點（`vercel.json` 的 crons），網站會檢查所有計畫，把下面這些事每人合成一封提醒信（同一件事只提醒一次）：
- 寄出期限前 2 天還沒寄、已經逾期（逾期時寄件人可以按「延期 2 週」，每張最多 2 次）
- 對方寄出滿 2 週還沒回報收到 → 問收件人「收到了嗎？」
- 收到回報期限過了 → 給主揪一封總結（還差幾張沒寄、沒收到）

寄出滿 1 個月還沒收到，雙方都可以在網站上標記「可能遺失」，之後收到還是可以回報；寄件人也可以「重寄一張」。

沒設定這些時網站照常運作，只是不會寄信。寄信出錯時 `/api/notify` 會回傳簡短原因（例如 `no-service-account`、`no-mail-config`）。

## 開發

```bash
npm install
npm run dev            # 本機開發（沒設定 .env 就是展示模式）
npm test               # 邏輯單元測試
npm run test:e2e       # 主要流程（展示模式，手機 375px＋桌機 1366px）
npm run test:rules     # Firestore 權限規則（需要 Java 25 以上）
npm run test:e2e:firebase  # 真正的 Firebase 版本，跑在模擬器上（需要 Java 25 以上）
npm run build:preview  # 展示模式預覽版（相對路徑、Google Fonts），輸出到 dist-preview/
```

預覽版放在 Claude Artifact：https://claude.ai/artifact/XHp3TRC8gmfr1EQHaKWCyW（只有 Eden 看得到，可從頁面分享）。

## 資料與權限

| 資料 | 誰看得到 |
| --- | --- |
| 計畫內容、明信片圖、報名名單（ID、編號、雨衣） | 所有人 |
| 使用者自己填的社群帳號 | 所有人（選填，不填就不顯示） |
| email | 只有本人（存在 Firebase Auth，不在資料庫） |
| 個人預設地址 | 只有本人 |
| 某計畫裡的收件地址 | 本人、主揪；主揪的地址給有報名的片友 |
| 寄出／收到狀態、日期、收片留言 | 所有人（總表上的狀態） |
| 寄出／收到時拍的照片 | 主揪和有報名的片友 |
| email 與通知設定 | 只有本人；寄信由伺服器做，誰都看不到對方 email |
| 寄信紀錄（避免重複寄） | 只有伺服器 |
| 延期次數、可能遺失標記 | 所有人（總表上的狀態） |

明信片圖縮小後直接存在 Firestore（每張 < 600KB），所以不需要 Firebase Storage，也就不用升級付費方案。

## 加到裝置主畫面

首頁有「加到裝置主畫面」按鈕（做法同教練點點名）：Android／電腦 Chrome 會直接跳出安裝視窗；iPhone、LINE、FB／IG 內建瀏覽器則顯示圖解步驟。圖示在 `public/icon-*.png`，設定在 `public/manifest.webmanifest`。要在正式網址（Vercel）上才裝得起來，預覽版 Artifact 只能看步驟畫面。
