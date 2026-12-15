# Volaitile Friday — Architecture Reference

## 1. Project Overview

**Volaitile Friday** is a desktop-first, AI-powered collaborative developer workspace combining:
- A **Monaco-powered multi-tab browser IDE** with debounced autosave, crash/refresh recovery, command palette, diagnostics, and Friday AI code assistance.
- **Real-time project collaboration** via Socket.IO (room chat, online presence, typing indicators, `@friday` and slash-command AI triggers).
- A **security-hardened Express 5 + MongoDB + Redis backend** with JWT authentication, token blacklisting, rate limiting, and per-project role-based access control.

---

## 2. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19 (`^19.2.8`), Vite 8 (`^8.2.0`), React Router DOM 7 (`^7.18.2`), Tailwind CSS 3 (`^3.4.19`), `@monaco-editor/react` (`^4.7.0`), `monaco-editor` (`^0.58.0`), Axios (`^1.19.0`), Socket.IO Client (`^4.8.4`), Three.js (`^0.186.1`), Remix Icon (`^4.9.1`), IBM Plex Mono |
| **Backend** | Node.js 20+ (ESM), Express 5 (`^5.2.1`), Mongoose 9 (`^9.9.0`), Socket.IO (`^4.8.4`), `ioredis` (`^5.4.2`), `bcrypt` (`^6.0.0`), `jsonwebtoken` (`^9.0.3`), `helmet`, `compression`, `morgan`, `cors`, `express-rate-limit`, `express-validator`, `@exortek/express-mongo-sanitize` |
| **Datastores** | MongoDB 7 (primary persistence), Redis 7 (optional; falls back to in-memory TTL cache via `HybridCacheService`) |
| **AI Provider** | Google Gemini REST API (`generativelanguage.googleapis.com`) with model-registry fallback and built-in offline engine fallback |
| **Testing & CI** | Vitest (`^5.0.5`) + Supertest (`^7.3.1`), ESLint 10, GitHub Actions CI |

---

## 3. Workspace Directory Layout

```text
.
├── .github/workflows/ci.yml        # Backend & Frontend CI pipeline (Node 20)
├── Backend/                        # Express 5 REST API & Socket.IO service
│   ├── config/                     # Env validation, CORS origins, AI model registry
│   ├── controllers/                # HTTP request handlers
│   ├── db/                         # MongoDB connection management
│   ├── middleware/                 # authUser, requireProjectMember, requireProjectOwner
│   ├── models/                     # Mongoose schemas: User, Project, File, Message
│   ├── routes/                     # Express route definitions
│   ├── scripts/                    # Owner migration script
│   ├── service/                    # Business logic, AI service, Redis hybrid cache, Socket.IO
│   ├── tests/                      # Vitest unit & integration test suites
│   ├── Dockerfile
│   └── package.json
├── frontend/                       # Vite + React 19 desktop SPA
│   ├── public/                     # Static icons & _redirects
│   ├── src/
│   │   ├── components/             # Shared UI, DesktopOnlyGuard, Background3D, dashboard & landing
│   │   ├── config/                 # Axios client & color palette constants
│   │   ├── context/                # UserContext & ToastContext
│   │   ├── hooks/                  # useProjectSocket, usePageMeta
│   │   ├── lib/                    # Socket.IO client singleton
│   │   ├── routes/                 # AppRoutes with ProtectedRoute, GuestRoute, DesktopOnlyGuard
│   │   ├── screens/                # Landing, Home, Dashboard, Login, Register, Project + editor/
│   │   └── utils/                  # editorLanguage, monacoSetup, platform, webgl, getErrorMessage
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── vercel.json
│   └── package.json
├── docs/                           # Architecture & setup documentation
├── scripts/                        # Validation & browser verification scripts
├── docker-compose.yml
├── render.yaml
└── README.md
```

---

## 4. Frontend Architecture

- **Desktop-Only Guard (`src/components/DesktopOnlyGuard.jsx`)**: Wraps all routes inside `BrowserRouter`. Viewports narrower than `1024px` display a clean desktop compatibility screen with a laptop graphic and **Return to Landing Page** button while preserving URL and authentication state.
- **Project Workspace (`src/screens/project.jsx`)**: Three-pane desktop IDE:
  - **Left**: Resizable, collapsible File Explorer (`FilesPanel.jsx`, `Ctrl/Cmd+B`) with file CRUD and multi-tab state persisted per project.
  - **Center**: `FileEditor.jsx` + lazy-loaded `MonacoCodePane.jsx` (`volaitile-friday-dark` theme, local Vite workers, per-file `ITextModel` & `viewState` preservation, `1000ms` debounced race-safe autosave, `localStorage` crash recovery, `CommandPaletteModal`, `DiffPreviewModal`, `BottomWorkspacePanel` for Problems & Workspace Log, and `EditorStatusBar`).
  - **Right**: Resizable, collapsible Collaboration & Chat panel (`ChatPanel.jsx`) plus toggleable `AiCodeAssistant.jsx` split pane supporting Generate, Security Review, Explain, cursor insertion, selection replacement, and diff-previewed full replacement.
- **Cross-Platform Shortcuts (`src/utils/platform.js`)**: Adapts shortcut labels (`⌘` on macOS, `Ctrl` on Windows/Linux) and handles both `metaKey`/`ctrlKey` and physical `e.code` keys.

---

## 5. Backend Architecture & API Structure

Entrypoint `Backend/server.js` attaches Socket.IO to the Express HTTP server created in `Backend/app.js`.

### API Route Groups
- **`/health`**: `GET /health/ping`, `GET /health/ready`, `GET /health`
- **`/users`**: `POST /users/register`, `POST /users/login`, `GET /users/search?q=`, `PUT /users/change-password`, `GET /users/profile`, `POST /users/logout`
- **`/projects`**: `POST /projects/create`, `GET /projects/all`, `GET /projects/get-project/:projectId`, `PUT /projects/add-user`, `DELETE /projects/:projectId`, `DELETE /projects/:projectId/members/:userId`
- **`/projects/:projectId/messages`**: `GET` (paginated), `POST` (rate-limited, broadcasts via Socket.IO)
- **`/projects/:projectId/files`**: `GET /`, `POST /`, `GET /:fileId`, `PUT /:fileId`, `DELETE /:fileId` (200 KB max content, 100 files max/project)
- **`/ai`**: `GET /ai/models`, `POST /ai/chat`, `POST /ai/generate-code`, `POST /ai/review`
- **`/tools`**: `POST /tools/generate-secret`, `POST /tools/validate-json`, `GET /tools/project-stats/:projectId`
- **`/dashboard`**: `GET /dashboard/activity`

### Socket.IO Events (`Backend/service/socket.service.js`)
- Client → Server: `project:join`, `project:leave`, `chat:typing`, `chat:send`
- Server → Client: `project:joined`, `project:error`, `presence:update`, `chat:typing`, `chat:message`, `project:removed`, `project:deleted`

---

## 6. Database Architecture (MongoDB / Mongoose)

- **`User` (`Backend/models/user.models.js`)**: `email` (unique, lowercase, 6–50 chars), `password` (`select: false`, bcrypt hash).
- **`Project` (`Backend/models/project.model.js`)**: `name` (lowercase), `owner` (`ObjectId` → `User`), `users` (`[ObjectId]` → `User`, capped at 25 in service). Indexes: `{ users: 1 }`, unique `{ owner: 1, name: 1 }`.
- **`File` (`Backend/models/file.model.js`)**: `projectId` (indexed), `name`, `path`, `content`, `language`, `updatedBy`, timestamps. Unique index: `{ projectId: 1, path: 1 }`.
- **`Message` (`Backend/models/message.model.js`)**: `projectId` (indexed), `sender`, `isAi`, `text` (max 4000), `model`, `source`, `requestedModel`, `latencyMs`, timestamps. Index: `{ projectId: 1, _id: 1 }`.

---

## 7. Authentication & Authorization Flow

1. Login/Register returns a signed JWT (`JWT_SECRET` ≥ 32 chars, `JWT_EXPIRES_IN`).
2. `authUser` (`Backend/middleware/auth.middleware.js`) extracts `Bearer <token>`, checks Redis blacklist (`HybridCacheService`), and verifies JWT signature/expiry.
3. Logout (`POST /users/logout`) writes the JWT into Redis/in-memory cache until token expiration.
4. `requireProjectMember` and `requireProjectOwner` (`Backend/middleware/projectAccess.js`) validate `ObjectId`s and project membership/ownership, normalizing `403`/`404` responses to `404` to prevent project enumeration.

---

## 8. Known Issues & Inconsistencies (Observed)

1. **Unused frontend dependencies**: `@react-three/drei`, `@react-three/fiber`, `@fontsource/anton`, and `@fontsource/ibm-plex-sans` remain in `frontend/package.json` from the original repository without active imports.
2. **Unused/duplicate assets**: `frontend/src/assets/{hero.png,react.svg,vite.svg}` are unused template assets; screenshots exist in both `screenshots/` and `frontend/screenshots/`.
3. **Env/Config mismatches**:
   - `Backend/.env.example` specifies `GEMINI_MODEL=gemini-2.5-flash-lite`, which is not in `Backend/config/aiModels.js`'s `AI_MODELS` allowlist, causing `getDefaultModelId()` to fall back to `gemini-3.5-flash-lite`.
   - `docker-compose.yml` uses DB name `volatile-friday`, whereas `Backend/.env.example` uses `volaitile_friday`.
   - `frontend/vercel.json` hardcodes `https://volaitile-friday.onrender.com` in `Content-Security-Policy-Report-Only`.
4. **Redis in production**: `HybridCacheService` falls back to memory when offline, while `auth.middleware.js` and `socket.service.js` return `503` / reject connections in `NODE_ENV=production` if Redis throws an error during blacklist lookup.
