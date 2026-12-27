# CafeScape — Jaipur Café Discovery & Management Platform

AI-powered specialty café discovery, owner management, and admin moderation platform for Jaipur, Rajasthan (React + TypeScript + Vite frontend, Supabase PostgreSQL/Auth/Storage, and FastAPI AI backend).

## Security Note on Environment Variables
- **Frontend (`.env`)**: public values **only** (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`).
- **Backend (`backend/.env`)**: server-side secrets **only** (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`).
- **NEVER** put `GEMINI_API_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in the frontend `.env` or prefix them with `VITE_`.

## 1. Frontend Setup (React + Vite)
```bash
npm install
cp .env.example .env
# Fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (public anon key only)
npm run dev
```

Build and type-check:
```bash
npm run build
```

## 2. Supabase Database Setup
Run the migrations in exact order inside the Supabase SQL Editor (see `supabase/SETUP.md`):
1. `0001_initial_schema.sql`
2. `0002_rls_policies.sql`
3. `0003_storage_buckets.sql`
4. `0004_owner_portal_hardening.sql`
5. `0005_admin_panel_and_audit.sql`
6. `0006_geospatial_discovery.sql`
7. `0007_security_and_integrity_fixes.sql`

Then run `supabase/tests/test_admin_authorization.sql` (in a rolled-back transaction) to verify RLS, column restrictions, and triggers.

## 3. FastAPI AI Backend Setup (Optional — Deterministic Fallback Available)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Fill SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and optional GEMINI_API_KEY
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Run backend tests:
```bash
cd backend
pytest
```

## 4. Production Deployment
- **Frontend:** Deploy `dist/` to Vercel/Netlify/Nginx with SPA fallback rewrites (`vercel.json` is included so deep links like `/explore` and `/admin/verification` serve `index.html`).
- **Backend:** Build and deploy `backend/Dockerfile` behind HTTPS with `CORS_ALLOWED_ORIGINS` set to your exact frontend origin. Only set `TRUST_PROXY_HEADERS=true` when running behind a trusted reverse proxy that overwrites `X-Forwarded-For`.
- **Legacy HTML mockups:** `server.js` serves only the original static prototype screens (`customer/`, `owner/`, `admin/`), not the React SPA.
