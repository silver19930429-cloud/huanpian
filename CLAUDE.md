# 幻片 — 給 AI 的開工規則

- 使用者 Eden 不是工程師：回報用白話、附手機截圖；要使用者動手的步驟放最上面。
- 一個 PR 一件事，依 README「進度」表的階段做；合併到 main（＝正式上線）一定要 Eden 說 OK。
- 舊功能不能壞：每個 PR 跑 `npm test`、`npm run test:e2e`；動到資料或權限再跑 `npm run test:rules`、`npm run test:e2e:firebase`（需 Java 25，雲端容器可 `apt-get install openjdk-25-jre-headless`，並把 JAVA_HOME 指過去）。結果寫進 PR 描述。
- 所有數字（剩餘張數、編號、狀態）只能用 `src/logic/slots.js` 算，不要在畫面裡另寫一套。
- 資料存取只經過 `src/store/`：`local.js`（展示模式）與 `firebase.js` 介面必須一致，兩邊一起改。
- 權限一律寫在 `firestore.rules` 並加測試；地址只給配對雙方。
- 視覺遵守「幻片 Postcard」設計系統（Eden 的 Artifact：https://claude.ai/artifact/2DDXthZZ8ZAtNsyL4CkTwW）。CSS 只用 `src/styles.css` 開頭的 tokens；文字色只用 ink／ink-muted／leaf／coral-ink；coral、gold、kraft 不當小字色；手寫體一頁最多一處；不用漸層與藍紫色。class 用 `hp-` 前綴，新增前先 grep 避免撞名。
- 每個畫面都要有空狀態；手機 375px 不可以橫向捲動。
