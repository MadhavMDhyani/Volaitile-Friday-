# Volaitile Friday

**Volaitile Friday** is a desktop-first, AI-powered collaborative developer workspace pairing an Express 5 + Socket.IO backend with a Vite + React 19 + Monaco Editor desktop IDE.

---

## Architecture & Tech Stack

- **Backend (`Backend/`)**: Node.js 20+ (ES Modules), Express 5, Mongoose 9, Socket.IO, `ioredis` (with in-memory TTL fallback), `express-rate-limit`, `express-validator`, Helmet, Compression, Morgan, Vitest, Supertest.
- **Frontend (`frontend/`)**: Vite 8, React 19, Tailwind CSS v3, `@monaco-editor/react` + `monaco-editor`, Axios, React Router v7, Socket.IO Client, Three.js, Remix Icon.
- **Datastores**: MongoDB 7 (primary persistence), Redis 7 (JWT blacklist & cache).
- **Deployment**: Docker, Docker Compose, Nginx, Render (`render.yaml`), Vercel (`frontend/vercel.json`), GitHub Actions CI.

For detailed technical documentation, see:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/SETUP_AND_DEPLOYMENT.md](docs/SETUP_AND_DEPLOYMENT.md)

---

## Workspace Layout

```text
.
├── .github/workflows/ci.yml   # GitHub Actions CI (Node 20)
├── Backend/                   # Express 5 REST API & Socket.IO server
├── frontend/                  # Vite + React 19 + Monaco desktop IDE
├── docs/                      # Architecture, setup, and deployment docs
├── scripts/                   # Validation & browser verification scripts
├── docker-compose.yml         # Container orchestration
├── render.yaml                # Render deployment spec
└── README.md
```

---

## Quick Start

### Backend
```powershell
cd Backend
copy .env.example .env
npm ci
npm run dev
```

### Frontend
```powershell
cd frontend
copy .env.example .env
npm ci
npm run dev
```

### Tests & Production Build
```powershell
# Backend tests (74 tests)
cd Backend
$env:JWT_SECRET = "<your-test-jwt-secret-min-32-chars>"
npm test

# Frontend lint & build
cd ..\frontend
npm run lint
npm run build
```

---

## Key Features

- **Desktop IDE Workspace (`>= 1024px`)**: Resizable File Explorer (`Ctrl/Cmd+B`), multi-tab Monaco Editor, collapsible bottom Problems & Workspace Log panel (`Ctrl/Cmd+\``), and resizable Team Chat sidebar.
- **Intelligent Autosave & Recovery**: `1000ms` debounced autosave with race-condition prevention, retry on failure, dirty-tab close protection, and `localStorage` crash recovery.
- **Friday AI Integration**: `GET /ai/models`, `POST /ai/chat`, `POST /ai/generate-code`, `POST /ai/review` with cursor insertion, selection replacement, and diff-previewed full replacement.
- **Cross-Platform Shortcuts**: Supports Windows/Linux (`Ctrl`) and macOS (`⌘` / `⌥`) shortcuts plus a Command Palette (`Ctrl/Cmd+Shift+P`).
