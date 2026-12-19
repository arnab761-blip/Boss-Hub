# Boss Hub

Private Messenger-style project chat, central PDF & file vault, pinned decisions, source tagging (`Messenger`, `Telegram`, `WhatsApp`), and lightweight tasks — powered by **Cloudflare Workers + D1 + Durable Objects (WebSockets) + optional R2** with **Login with Google**.

## Live URL

- **Production:** `https://boss-hub.arnab-rts761.workers.dev`
- **GitHub Repo:** `https://github.com/arnab761-blip/Boss-Hub.git`

## Architecture

- **Frontend:** React 19 + Vite + Tailwind CSS v4 + Lucide Icons (Light/Dark mode, Messenger-style layout, Bangla + English typography, PWA manifest)
- **Backend API:** Cloudflare Worker (`worker/index.ts`)
- **Realtime Sync & Presence:** Cloudflare Durable Objects (`ChatRoomDO`) with WebSocket Hibernation API
- **Database & File Storage:** Cloudflare D1 (`boss-hub-db`, APAC). Automatically uses **Cloudflare R2** when bound as `FILES`, and seamlessly falls back to chunked D1 blob storage (`file_blobs`, up to 8 MB per file) until R2 is enabled.
- **Auth:** Google OAuth 2.0 + PKCE (`HttpOnly` server-side session tokens hashed with SHA-256 in D1) with invite-only Gmail allowlist and an admin toggle to enable public signup for future global launch.

## Required Setup for "Login with Google"

1. Go to [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Create an **OAuth 2.0 Client ID** (Web application).
3. Add these **Authorized redirect URIs**:
   - `https://boss-hub.arnab-rts761.workers.dev/api/auth/google/callback`
   - `http://localhost:5173/api/auth/google/callback`
4. Add the two secrets to the Cloudflare Worker (via Dashboard → Workers → `boss-hub` → Settings → Variables and Secrets, or CLI):
   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
5. Sign in with `arnab.rts761@gmail.com` (or `arnabarnab761@gmail.com`), open **Settings → Team Access**, and add **Rafi Boss's Gmail** to the invite allowlist.

## Optional: Enable Cloudflare R2 (10 GB Free Storage)

1. Enable **R2** in your Cloudflare Dashboard.
2. Create a bucket named `boss-hub-files`.
3. Add this to `wrangler.jsonc`:
   ```jsonc
   "r2_buckets": [
     { "binding": "FILES", "bucket_name": "boss-hub-files" }
   ]
   ```
4. Redeploy — new uploads automatically go to R2 (up to 25 MB per file) while existing D1 files keep working!

## Local Development

```bash
npm install
npm run typecheck
npm run dev
```

By default, `vite.config.ts` proxies `/api` and WebSockets (`/api/ws`) to your live Cloudflare Worker so you can iterate on UI designs on `http://localhost:5173` without needing local `workerd`.
