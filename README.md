# CampusDrive — Multi-Tenant SaaS File Vault

## 1. Project Overview

- **Project Name:** CampusDrive
- **Student Name:** `[YOUR FULL NAME]`
- **University Roll Number:** `[YOUR ROLL NUMBER]`
- **Problem Chosen:** Problem 3 · CampusDrive (Cloud Hackathon 2026 — 25VA302)
- **Summary:** Multi-tenant cloud file vault for ABES clubs with quotas, versioning, deduplication, and expiring links.

---

## 2. System Parameters

All mandatory hackathon parameters are centralized in a single file: **[`backend/src/config/systemConfig.js`](backend/src/config/systemConfig.js)** (and served dynamically to the UI via `GET /api/config`, so changing a value once updates both enforcement and display).

| Parameter | Value | Config Key in `systemConfig.js` |
|---|---|---|
| Quota per tenant | **15 MB** (`15,728,640` bytes) | `TENANT_QUOTA_MB` / `TENANT_QUOTA_BYTES` |
| Share-link expiry | **10 minutes** (`600,000` ms) | `SHARE_LINK_EXPIRY_MINUTES` / `SHARE_LINK_EXPIRY_MS` |
| Versions kept | **3** (older versions deleted automatically) | `MAX_VERSIONS_KEPT` |
| Allowed file types | **PDF, PNG, JPG, and DOCX** (magic-bytes validated) | `ALLOWED_EXTENSIONS` / `ALLOWED_MIME_TYPES` |

---

## 3. Technical Architecture

![CampusDrive Architecture Diagram](docs/architecture.svg)

*(You can export `docs/architecture.svg` to PNG or PDF before uploading to the submission form.)*

| Layer | Technology & Platform | Cloud Service Model | Why This Choice |
|---|---|---|---|
| **Frontend (UI)** | React 18 + Vite + Tailwind CSS + Recharts on **Vercel** | **PaaS** (with managed Edge CDN) | Zero server management, automatic Git deploys, instant HTTPS, global CDN caching for static assets. |
| **Backend (API)** | Node.js + Express REST API on **Render** (Free Web Service) | **PaaS** | Stateless container execution from GitHub; files stay in RAM only via `multer.memoryStorage()` and never touch local disk. |
| **Database** | **PostgreSQL** on **Supabase Free** (Neon Postgres compatible) | **PaaS / DBaaS** | Managed ACID relational store for tenants, users, versions, SHA-256 blob index, share links, audit logs, and usage snapshots. |
| **Object Storage** | **Supabase Storage** private bucket *(Cloudinary optional via env)* | **PaaS** (Object Storage) | Durable content-addressed binary storage (`blobs/<sha256>.<ext>`), surviving Render restarts and redeploys with zero data loss. |
| **Source Control** | **GitHub** public repository | **SaaS** | Version control, commit history, and CI/CD trigger for Vercel & Render. |
| **AI Bonus (Optional)** | **Hugging Face Inference API** *(with local extractive fallback)* | **SaaS** (Serverless Inference) | Card-free PDF summarization and automatic keyword tagging. |

---

## 4. Proof of Zero Cost

Every platform used runs exclusively on free plans:

| Platform | Plan Used | Free Allowance |
|---|---|---|
| Vercel | Hobby (Free) | Personal non-commercial hosting, ~100 GB bandwidth/month |
| Render | Free Web Service | 750 instance hours/month (sleeps after 15 min idle) |
| Supabase | Free Tier | 500 MB Postgres database + 1 GB object storage + 5 GB egress |
| GitHub | Free | Public repositories |
| Hugging Face (optional) | Free Inference API | Card-free serverless model calls |

> **Confirmation:** No credit card or debit card was entered on any platform, and no paid or pay-as-you-go plan was started.

---

## 5. Scaling to 800 Users

If all 800 ABES students open and upload to CampusDrive at the exact same moment:

1. **What fails first?**
   - **Render Free single instance (512 MB RAM / 0.1 CPU):** Because uploads buffer in RAM (`multer.memoryStorage()`), concurrent multi-MB uploads can exhaust RAM or stall the event loop, causing HTTP `502`/`503` timeouts.
   - **Database connection pool:** `pg.Pool` is capped at `max: 10`; concurrent queries queue behind slow uploads and Supabase Free's connection cap.
   - **Render cold start & rate limits:** Waking from idle takes ~50 seconds, and Supabase Free egress/bandwidth limits can throttle heavy downloads.

2. **How elasticity handles it:**
   - **Horizontal scaling / serverless API:** Run multiple stateless backend instances behind a load balancer (Render autoscaling or serverless functions) — works immediately because zero session/file state lives in server memory or disk.
   - **Direct-to-object-storage uploads:** Issue short-lived **pre-signed upload URLs** so browsers stream file bytes directly to Supabase Storage / S3 instead of routing megabytes through the Node.js API server.
   - **Connection pooling (PgBouncer):** Place Supabase's transaction pooler in front of Postgres to multiplex hundreds of concurrent clients over a small pool of DB connections.
   - **CDN & caching:** Cache public share-link responses (`Cache-Control` until expiry) at the edge and keep static assets on Vercel's global CDN.

---

## 6. Setup and API

### Run Locally

1. **Clone the repository**
   ```bash
   git clone https://github.com/<your-username>/campusdrive.git
   cd campusdrive
   ```

2. **Configure & start the backend**
   ```bash
   cd backend
   cp .env.example .env
   # Fill in DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET, ROLL_NO
   npm install
   npm run db:init   # Creates all tables (safe to re-run)
   npm run dev       # Starts on http://localhost:5000
   ```

3. **Configure & start the frontend**
   ```bash
   cd ../frontend
   cp .env.example .env
   # Set VITE_API_URL=http://localhost:5000
   npm install
   npm run dev       # Starts on http://localhost:5173
   ```

4. **Run automated backend tests**
   ```bash
   cd backend
   npm test
   ```

### Environment Variables (from `backend/.env.example`)

`PORT`, `NODE_ENV`, `FRONTEND_URL`, `PUBLIC_BACKEND_URL`, `ROLL_NO`, `PROBLEM_NUMBER`, `GIT_COMMIT`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `DATABASE_URL`, `DATABASE_SSL`, `STORAGE_PROVIDER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER`, `HF_API_TOKEN`, `HF_SUMMARY_MODEL`

Frontend (`frontend/.env.example`): `VITE_API_URL`

### REST API Reference

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Returns `{ "roll_no", "problem": 3, "commit" }` |
| `GET` | `/api/config` | Public | Returns live system parameters from `systemConfig.js` |
| `POST` | `/api/auth/signup` | Public | Create a new tenant workspace and become its `owner` |
| `POST` | `/api/auth/join` | Public | Join an existing tenant with an invite code as `member` |
| `POST` | `/api/auth/login` | Public | Authenticate and receive stateless JWT |
| `GET` | `/api/auth/me` | JWT | Current user and tenant profile |
| `POST` | `/api/files` | JWT | Upload file (`multipart/form-data`, field `file`). Validates type + magic bytes, SHA-256 deduplication, quota check with exact numbers, versioning (keeps latest 3) |
| `GET` | `/api/files` | JWT | List caller's tenant files (supports `?search=` and `?type=`) |
| `GET` | `/api/files/:id` | JWT | Get file metadata + kept versions (tenant-isolated) |
| `GET` | `/api/files/:id/download` | JWT | Stream file from cloud object storage (`?versionId=`, `?preview=1`) |
| `GET` | `/api/files/:id/versions` | JWT | List up to 3 kept versions of a file |
| `POST` | `/api/files/:id/versions/:versionId/restore` | JWT | Restore an older version as the new current version |
| `POST` | `/api/files/:id/share` | JWT | Create a 10-minute expiring public share link |
| `POST` | `/api/files/:id/ai-summary` | JWT | Generate / refresh AI summary and tags for a PDF |
| `DELETE` | `/api/files/:id` | JWT | Delete file & versions (owner or uploader), freeing quota & unreferenced cloud blobs immediately |
| `GET` | `/s/:token` | Public | Download via share token. Returns **`HTTP 410 Gone`** with clear message after expiry |
| `GET` | `/api/tenants/:id/usage` | JWT | Quota stats (`quotaBytes`, `usedBytes`, `remainingBytes`, `logicalBytes`, `savedBytes`, `history[]`) — `403` for other tenants |
| `GET` | `/api/tenants/:id/activity` | JWT | Tenant audit trail (`upload`, `download`, `share`, `restore`, `delete`) |
| `GET` | `/api/tenants/:id/members` | JWT | Tenant member list (invite code visible to `owner` only) |
| `POST` | `/api/tenants/:id/invite/regenerate` | Owner JWT | Regenerate tenant invite code |

### Bonus Features Implemented

- **SHA-256 Content Deduplication:** Identical content hashes are stored once in cloud object storage and counted once per tenant, with reference-counted cleanup on delete/eviction.
- **Usage Chart Over Time:** Interactive Recharts area graph comparing deduplicated billable storage vs. logical total across snapshots.
- **In-Browser Previews:** Modal previewer for PDFs (`<iframe>`) and PNG/JPG images (`<img>`).
- **AI Bonus (PDF Summary & Auto-Tags):** Uses free Hugging Face Inference API when `HF_API_TOKEN` is set, with transparent local extractive fallback otherwise.

---

## 7. Important Links

- **Live Demo (Frontend):** `https://<your-app>.vercel.app`
- **Backend `/health`:** `https://<your-api>.onrender.com/health`
- **GitHub Repository:** `https://github.com/<your-username>/campusdrive`
- **Demo Video (2–3 min):** `https://youtu.be/<your-video-id>`

---

## 8. Declaration

This project is my own individual work completed within the 48-hour Cloud Hackathon 2026 window. I understand and can explain every file and make a live change during the viva.

- **AI Tools Used:** `[List any AI tools used and for what purpose, e.g., code scaffolding, debugging, documentation]`
