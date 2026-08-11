# AI Wiki Dashboard

一個以 Next.js 建立的 Markdown 知識庫介面，將筆記轉成可瀏覽的卡片、概念連結圖與具備頁面上下文的 AI Copilot。

## 功能

- 讀取本機或 repository 內的 Markdown 內容
- 以 `[[WikiLink]]` 建立來源與概念之間的連結
- 以卡片、分類與近期內容瀏覽知識庫
- 透過 Gemini API 進行內容問答與洞見整理
- 使用 `CONTENT_DIR` 切換不同內容目錄

repository 內的 `publish-content/` 只提供可公開的最小示範資料。個人筆記、公司文件、付費文章全文與其他未授權內容應放在 repository 外，並透過本機環境變數讀取。

## Getting Started

1. 安裝依賴：

   ```bash
   npm install
   ```

2. 建立環境變數檔：

   ```bash
   cp .env.example .env.local
   ```

3. 填入 `GOOGLE_GENERATIVE_AI_API_KEY`，再啟動：

   ```bash
   npm run dev
   ```

打開 [http://localhost:3000](http://localhost:3000) 即可查看示範知識庫。

## 使用自己的內容

將 `CONTENT_DIR` 指向 repository 外、由你自行管理的 Markdown 目錄：

```env
CONTENT_DIR=/absolute/path/to/your/markdown-vault
```

目錄至少需要一個 `index.md`。首頁會從 `index.md` 讀取 `來源摘要：` 與 `重要概念索引` 區段，再從同一個目錄載入連結的 Markdown 檔案。

請在提交前檢查 `git status` 與 `git diff --cached`，確認沒有把個人筆記、API key、內部資料或未授權全文加入 `publish-content/`。本公開版本不包含自動同步與自動 push 腳本；內容發布應由使用者自行審核後完成。

## Build 與部署

```bash
npm run build
npm run start
```

部署到支援 Next.js 的平台時，請設定：

```env
CONTENT_DIR=./publish-content
GOOGLE_GENERATIVE_AI_API_KEY=your_key
```

若使用外部內容目錄，請確認部署環境確實能讀取該目錄，並且其內容已經過授權與隱私檢查。

## License

程式碼採用 [MIT License](./LICENSE)。`publish-content/` 中的示範內容僅供展示；你加入的內容仍由你自行負責其著作權、隱私與授權。
