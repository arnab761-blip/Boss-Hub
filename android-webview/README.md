# Boss Hub — Standalone Android WebView APK (Capacitor)

This folder creates a **separate WebView-based `.apk`** (`dev.bossingram.bosshub.webview`) that:
- Shows **NO** `"This app is running in Chrome"` message.
- Installs **side-by-side** with the existing TWA APK (`dev.workers.bossingram.boss_hub.twa`).
- Loads `https://boss-hub.bossingram.workers.dev` live so UI/feature updates still arrive automatically.
- Keeps the main Cloudflare Workers repo & build **100% untouched**.

## How to Download the `.apk` (No Android Studio Needed!)

1. Open your GitHub repo: `https://github.com/arnab761-blip/Boss-Hub`
2. Go to the **Actions** tab.
3. Click **Build WebView APK** on the left sidebar → click **Run workflow** → **Run workflow**.
4. Wait ~2–3 minutes until it turns green ✅.
5. Open the finished run and download **`BossHub-WebView-APK`** under **Artifacts**.
6. Unzip it, rename `app-debug.apk` to `BossHub_WebView_1.0.apk`, and upload to Google Drive!

## Important Note About Google Login inside WebView

Google blocks standard OAuth web sign-in inside embedded Android WebViews (`Error 403: disallowed_useragent`).
- To use **Continue with Google**, use the **TWA APK** (`Boss Hub.apk`).
- If you want login inside this **WebView APK** as well, ask to add either **Email + Password login** or **Native Google Sign-In**.
