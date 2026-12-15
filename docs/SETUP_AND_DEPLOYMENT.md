# Volaitile Friday — Setup, Testing & Deployment Guide

## 1. Prerequisites

- **Node.js 20+** and **npm 10+**
- **MongoDB 7+** (local instance or MongoDB Atlas)
- **Redis 7+** (optional in development — falls back to in-memory TTL cache)
- **Git for Windows** (required if linking `D:\Volaitile-Friday` to your GitHub remote)

---

## 2. Environment Setup

### Backend (`Backend/.env`)
Copy `Backend/.env.example` to `Backend/.env` and configure:
- `PORT` (default `3000`)
- `NODE_ENV` (`development` | `production` | `test`)
- `CLIENT_URL` (comma-separated allowed CORS origins, e.g. `http://localhost:5173`)
- `TRUST_PROXY` (`1` behind reverse proxy, `0` direct)
- `MONGODB_URI` (**required**)
- `JWT_SECRET` (**required**, ≥ 32 characters)
- `JWT_EXPIRES_IN` (e.g. `1d` / `24h`)
- `REDIS_URL` or `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` (optional)
- `GEMINI_API_KEY` & `GEMINI_MODEL` (optional; falls back to built-in offline engine if unset)

### Frontend (`frontend/.env`)
Copy `frontend/.env.example` to `frontend/.env`:
```env
VITE_API_BASE_URL=http://localhost:3000
```
*(In production builds, `VITE_API_BASE_URL` must be set or the bundle throws `App is not configured` at runtime.)*

---

## 3. Installation & Startup Commands

### Backend
```powershell
cd D:\Volaitile-Friday\Backend
npm ci
npm run dev       # Development with node --watch server.js
# or:
npm start         # Production start (node server.js)
```

### Frontend
```powershell
cd D:\Volaitile-Friday\frontend
npm ci
npm run dev       # Vite dev server on http://localhost:5173
```

---

## 4. Testing, Linting & Build Commands

### Backend Tests & Syntax Check
```powershell
cd D:\Volaitile-Friday\Backend
$env:JWT_SECRET = "<your-test-jwt-secret-min-32-chars>"
npm test          # Runs 7 Vitest files (74 DB-independent unit & integration tests)
```

### Frontend Lint & Production Build
```powershell
cd D:\Volaitile-Friday\frontend
npm run lint      # ESLint across src/
npm run build     # Builds production assets + Monaco workers into dist/
npm run preview   # Preview production dist/ locally
```

---

## 5. Deployment Instructions

### Option A: Docker Compose (Full Local/Server Stack)
1. Create `Backend/.env` from `Backend/.env.example` with a strong `JWT_SECRET`.
2. From `D:\Volaitile-Friday`:
   ```powershell
   docker compose up -d --build
   ```
   - Frontend Nginx serves on port `80` and proxies `/socket.io/` to `backend:3000`.
   - Backend listens on port `3000` with healthcheck `/health/ping`.
   - MongoDB and Redis run on the internal Docker network only.

### Option B: Split-Host Cloud Deployment
- **Frontend (Vercel / Netlify / Cloudflare Pages)**:
  - Root directory: `frontend`
  - Build command: `npm run build` (`dist/`)
  - Set `VITE_API_BASE_URL` to your deployed backend URL.
  - SPA rewrites are configured in `frontend/vercel.json` and `frontend/public/_redirects`.
- **Backend (Render / Fly.io / Railway)**:
  - Preconfigured in `render.yaml` (`rootDir: Backend`, `buildCommand: npm ci`, `startCommand: npm start`, `healthCheckPath: /health/ping`) or use `Backend/Dockerfile`.
  - Configure `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, `TRUST_PROXY=1`, `REDIS_URL`, and `GEMINI_API_KEY`.

---

## 6. Linking `D:\Volaitile-Friday` to GitHub (After Installing Git)

Once **Git for Windows** is installed:
```powershell
cd D:\Volaitile-Friday
git init
git remote add origin https://github.com/MadhavMDhyani/Volaitile-Friday-.git
git fetch origin
git checkout -b backup/github-main origin/main
git checkout -b feat/desktop-monaco-workspace
git add .
git status
```
Review `git status` (ensure no `.env` files are staged) before committing and pushing.
