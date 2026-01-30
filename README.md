# Context Assistant

A production-grade, local-first AI desktop assistant built with Electron, React, and Python.

## 🚀 Features

- **Collapsible Sidebar Chatbot** - AI-powered chat interface with Groq's Llama-3.1
- **File Workspace** - Import and manage files/folders with semantic indexing
- **Local-First Privacy** - Explicit permission-based file access
- **Keyboard Shortcuts** - Optimized for productivity
  - `Cmd/Ctrl + B` - Toggle sidebar
  - `Cmd/Ctrl + I` - Import files
  - `Cmd/Ctrl + K` - Focus chat
- **Dark Glassmorphism UI** - Modern, Raycast-inspired design

## 🏗️ Architecture

- **Frontend**: React 18 + Tailwind CSS + Vite
- **State**: Zustand for global state management
- **Backend**: Python with Groq API (Llama-3.1-8b-instant)
- **Database**: LanceDB for vector embeddings
- **Security**: Electron contextBridge with IPC channel whitelisting

## 📦 Installation

### Prerequisites
- Node.js 18+
- Python 3.8+
- npm

### Setup

1. Clone the repository
```bash
git clone <your-repo-url>
cd context_assistant
```

2. Install dependencies
```bash
npm install
pip install -r requirements.txt
```

3. Add your API key
Create a `controller.js` and update the Groq API key:
```javascript
const GROQ_API_KEY = 'your-groq-api-key-here'
```

4. Build React app
```bash
npm run build
```

5. Run the app
```bash
npm start
```

## 🔒 Security

- **No background file scanning** - All file access requires explicit user interaction
- **contextBridge isolation** - Renderer process has zero Node.js access
- **UUID-based permissions** - Each imported file tracked with unique ID
- **Whitelisted IPC channels** - Only approved messages allowed

## 📁 Project Structure

```
context_assistant/
├── view/
│   ├── src/
│   │   ├── components/    # React components
│   │   ├── App.jsx        # Root component
│   │   ├── store.js       # Zustand state
│   │   └── index.css      # Tailwind base
│   └── index.html
├── brain/
│   └── indexer.py         # Python message dispatcher
├── controller.js          # Electron main process
├── preload.js             # Secure IPC bridge
├── vite.config.js         # React build config
└── package.json

```

## 🛠️ Development

### Run in dev mode
```bash
npm run dev    # Start Vite dev server (port 3000)
npm start      # Start Electron (loads from dev server)
```

### Build for production
```bash
npm run build  # Creates dist/
npm start      # Electron loads dist/index.html
```

## 🧪 Message Protocol

### IPC Events

**Renderer → Main:**
- `file:import_dialog` - Open file picker
- `file:remove` - Remove file from workspace
- `chat:send` - Send chat message

**Main → Renderer:**
- `file:imported` - Files added
- `file:indexed` - Indexing complete
- `chat:response` - AI response

**Main ↔ Python (JSON over stdin/stdout):**
```json
{"type": "file_add", "file_id": "uuid", "path": "/path"}
{"type": "chat", "query": "Hello"}
```

## 📝 License

MIT

## 🙏 Credits

Built with:
- [Electron](https://www.electronjs.org/)
- [React](https://react.dev/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Groq API](https://groq.com/)
- [LanceDB](https://lancedb.com/)
