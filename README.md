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
| 3 | ~~email 通知~~ → 改成第 6 階段的推播＋站內通知（不用買網域） | 已取代 |
| 4 | 自動提醒（每天早上 9 點）、延期、可能遺失 | 完成 |
| 5 | 收片相簿、複製 PTT 收寄回報文字、計畫完成標示 | 完成 |
| 6 | 手機推播＋站內通知（報名、寄出、收到、每天提醒；可在個人資料關掉推播） | 完成 |
| 7 | 「公開計畫」頁＋私人計畫（開團時選；私人的只靠分享連結） | 完成 |
| 8 | 意見回饋、贊助連結（每頁最下面）、站長頁：看回饋、發公告給所有人 | 完成 |
| 9 | 正式網址 huanpian.tw；Email 通知（報名、寄出、收到、每天提醒；可在個人資料分開關掉推播和 Email） | 完成 |
| 10 | 公開計畫頁分三區：公開中、進行中（額滿／截止，灰色跑馬燈）、已完成（完成日期郵戳）；後兩區只看預覽圖 | 完成 |
| 11 | 頁尾「更新紀錄」頁（意見回饋／更新紀錄／贊助幻片），沒登入也能看、不發通知；內容寫在 `src/logic/changelog.js` | 完成 |
| 12 | 計畫類別：開團選明信片／卡片／信件交換（不同顏色標記，舊計畫算明信片）；公開計畫可依類別篩選 | 完成 |
| 13 | 有新版本時，畫面下方提示「有新版本｜更新／暫時不用」（打開時、回到畫面時、每 15 分鐘檢查 `version.json`） | 本版 |
| 13 | 站長頁直接寫、改、刪更新紀錄（存 Firestore `changelog`，可勾選同時發通知）；發過的公告可以修改（大家通知頁裡的那則一起改，不再推播） | 本版 |
| 14 | 主揪可以刪除整個計畫（確認視窗，刪了不能復原；報名的片友會收到站內通知、推播和 Email）；編輯計畫內容時可以換圖、改數量（不能少於已經發出去的最大號碼） | 完成 |
| 15 | 編輯計畫內容時可以新增、刪除款式（最多 10 款；新款式接在最後一款後面；有人報名的款式不能刪，已發出的編號不變） | 本版 |
| 16 | 開新計畫邊填邊自動存草稿（只存同一台裝置，圖片也存）；下次打開可選「繼續填寫」或「重新開始」，送出後草稿清掉；按鈕改叫「送出計畫」 | 本版 |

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

### 3. 通知（推播＋站內通知）

所有通知都會出現在網站上方的「通知」頁（有新的會亮紅點），報名、寄出、收到、計畫被刪除和每天提醒也會寄 Email（站長公告不寄信）；使用者在「個人資料」按「開啟這台裝置的推播」後，手機或電腦也會直接跳出通知。iPhone 要先把幻片「加到主畫面」、從主畫面打開才能開推播（iOS 16.4 以後）。

1. Firebase 專案設定（齒輪）→「服務帳戶」→「產生新的私密金鑰」→ 下載一個 JSON 檔。**這個檔案等於管理員鑰匙，不要傳給任何人、不要放進 GitHub。**
2. Vercel → Settings → Environment Variables，新增下面幾個，**Production 和 Preview 都要勾**：
   - `FIREBASE_SERVICE_ACCOUNT`：第 1 步 JSON 檔的**全部內容**（用記事本打開、全選、複製貼上）
   - `VAPID_PRIVATE_KEY`：推播的私密金鑰。公開金鑰寫在 `src/logic/pushKey.js`，兩個是一對，要換就一起換（產生方法：`npx web-push generate-vapid-keys`）。
   - `CRON_SECRET`：自己打一串 20 個字以上的亂碼（英文數字），每天自動提醒要用；Vercel 會自動帶給 `/api/cron`
   - `RESEND_API_KEY`：寄 Email 用（Resend → API Keys 建立，權限選 Sending access）。沒設定就只有站內通知＋推播。網域 huanpian.tw 要先在 Resend 驗證過。
   - `MAIL_FROM`（可不填）：寄件人，預設 `幻片 <notify@huanpian.tw>`
   - `SITE_URL`（可不填）：信裡連結的網址，預設 `https://huanpian.tw`
3. Redeploy。

每天台灣時間早上 9 點（`vercel.json` 的 crons），網站會檢查所有計畫，把下面這些事每人合成一則提醒（同一件事只提醒一次）：
- 寄出期限前 2 天還沒寄、已經逾期（逾期時寄件人可以按「延期 2 週」，每張最多 2 次）
- 對方寄出滿 2 週還沒回報收到 → 問收件人「收到了嗎？」
- 收到回報期限過了 → 給主揪一則總結（還差幾張沒寄、沒收到）

寄出滿 1 個月還沒收到，雙方都可以在網站上標記「可能遺失」，之後收到還是可以回報；寄件人也可以「重寄一張」。

沒設定這些時網站照常運作，只是不會有通知。

### 4. 設定站長（看意見回饋、發公告）

站長名單只能在 Firebase console 加，網站上沒辦法把自己變成站長。

1. Firebase console →「Authentication」→「使用者」，找到你的帳號，複製「使用者 UID」。
2. 「Firestore Database」→「資料」→「開始集合」，集合 ID 填 `admins`；文件 ID 貼上剛剛的 UID，欄位隨便加一個（例如 `name` = `Eden`），儲存。
3. 回網站重新整理，每頁最下面會多一個「站長頁」。在站長頁可以寫更新紀錄、發通知給所有人，發過的公告也能修改。

使用者在每頁最下面按「意見回饋」送出的內容只有站長看得到，站長也會收到通知。站長頁發的公告會出現在每個人的「通知」頁，有開推播的人手機也會跳出來（使用者可以在個人資料關掉「站長公告」的推播）。出錯時 `/api/notify` 會回傳簡短原因（例如 `no-service-account`、`no-vapid-key`）。

## 資料與權限

| 資料 | 誰看得到 |
| --- | --- |
| 計畫內容、明信片圖、報名名單（ID、編號、雨衣） | 有連結的人都看得到；公開計畫另外列在「公開計畫」頁，私人計畫不會被列出（不能一次查全部計畫） |
| 使用者自己填的社群帳號 | 所有人（選填，不填就不顯示） |
| email | 只有本人（存在 Firebase Auth，不在資料庫） |
| 個人預設地址 | 只有本人 |
| 某計畫裡的收件地址 | 本人、主揪；主揪的地址給有報名的片友 |
| 寄出／收到狀態、日期、收片留言 | 所有人（總表上的狀態） |
| 寄出／收到時拍的照片 | 主揪和有報名的片友 |
| email 與推播設定 | 只有本人 |
| 站內通知 | 只有本人（伺服器寫入，本人只能標記已讀） |
| 推播訂閱（每台裝置一筆） | 只有本人 |
| 已通知紀錄（避免重複通知） | 只有伺服器 |
| 意見回饋 | 只有站長（送出的人送出後也看不到） |
| 站長名單、發過的公告 | 只有站長（名單只能在 Firebase console 改） |
| 延期次數、可能遺失標記 | 所有人（總表上的狀態） |

明信片圖縮小後直接存在 Firestore（每張 < 600KB），所以不需要 Firebase Storage，也就不用升級付費方案。

## 加到裝置主畫面

首頁有「加到裝置主畫面」按鈕（做法同教練點點名）：Android／電腦 Chrome 會直接跳出安裝視窗；iPhone、LINE、FB／IG 內建瀏覽器則顯示圖解步驟。圖示在 `public/icon-*.png`，設定在 `public/manifest.webmanifest`。要在正式網址（Vercel）上才裝得起來，預覽版 Artifact 只能看步驟畫面。
