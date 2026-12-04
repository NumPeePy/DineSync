# DineSync — The Urban Fork

Gaming-first smart restaurant dining, two-step Wi-Fi-first tabletop QR check-in, multiplayer arcade, kitchen display (KDS), waiter floor manager, inventory/reservation operations, and owner command center for **The Urban Fork** (Koregaon Park, Pune).

## Architecture Overview

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router (`/home`, `/arcade`, `/menu`, `/orders`, `/profile`, `/join/:token`, `/play/room/:roomCode`, `/ops/kitchen`, `/ops/waiter`, `/ops/owner`, `/ops/owner/qr`), `qrcode`, and `jsqr`.
- **Backend**: Express + Socket.IO (`server.ts`, `server/app.ts`, `server/db.ts`, `server/multiplayer.ts`) serving REST APIs, real-time WebSocket updates, and built static assets.
- **Database**: SQLite via Node.js built-in `node:sqlite` (`DatabaseSync` with WAL mode & foreign keys). On the free Render tier, the database file is restored from and snapshotted to a private Supabase Storage bucket because Render Free has an ephemeral filesystem. This snapshot approach preserves the existing synchronous SQLite application for a single-instance demo; it is not a PostgreSQL migration.
- **AI**: Server-side `@google/genai` integration (`/api/ai/ingredient-intelligence` grounded in verified SQLite dish records, and `/api/ai/owner-insights` protected by Owner RBAC).

## Two-Step Wi-Fi-First Customer Entry & Technical Boundaries

1. **Combined Tabletop Tent Sign (`/ops/owner/qr` -> `View / Print 2-QR Sign`)**:
   - **QR 1 (Guest Wi-Fi)**: Encodes `WIFI:T:<WPA|WEP|nopass>;S:<SSID>;P:<PASSWORD>;H:<true|false>;;` with proper escaping (`\`, `;`, `,`, `:`, `"`). Guests scan QR 1 with their phone's native camera and confirm joining the network in the phone OS.
   - **QR 2 (Unique Revocable Table QR)**: Encodes `/join/:token` unique to each physical table. Once connected, guests scan QR 2 to check into the table's live Dining Session.
   - Includes downloadable composite PNG sign, individual QR PNG downloads, and print-ready layout (`@media print`).
2. **Mobile-First `/join/:token` Check-In Flow**:
   - Resolves restaurant, branch, table, seat count, active Dining Session, and Wi-Fi hint (`GET /api/tables/qr/:token`).
   - Restores persistent `guestId` across refreshes; distinct guests scanning the same table receive separate `guestId`s sharing one `diningSessionId`; scanning a different table prompts confirmation before switching.
   - Invalid, expired (`410`), and revoked tokens present recovery actions with camera/upload/manual QR scanner.
3. **Browser Limitations (Accurately Enforced)**:
   - A standard web browser cannot silently turn on Wi-Fi, connect a phone to an SSID, read the current Wi-Fi network reliably across platforms, or bypass OS camera prompts. DineSync never claims automatic/silent Wi-Fi connection.
   - An optional router-dependent **Captive-Portal Redirect Note / Toggle** is configurable in `/ops/owner/qr`, clearly documented as requiring restaurant router/AP configuration.

## Dark / Light / System Theme

- **Dark mode is the default** for first-time visitors (`dinesync_theme_v1` in `localStorage`, initialized via a synchronous `<script>` in `index.html` to avoid flash of wrong theme).
- Users can switch between **Dark**, **Light** (original Warm Ivory `#F7F5F0` / `#FFFFFF` / `#222522`), and **System** (`prefers-color-scheme`) from the top bar or Profile screen.
- QR codes always render inside high-contrast `#FFFFFF` quiet zones for reliable scanning in every theme.

## Dining, Operations & Arcade Capabilities

- **Visual Assets**: Unique local dish artwork for all **26 menu items** (`/public/assets/menu/`) and artwork for all **18 arcade titles** (14 native + 4 external) in `/public/assets/games/`.
- **Menu, Favorites & Inventory**: 26 dishes across 6 categories, `Saved` dish bookmarks persisted per guest (`PATCH /api/guests/me`), stock count (`stockQty`) with atomic decrement + idempotency key deduplication on order submission (`POST /api/orders`), `409` oversell guard, automatic `Sold Out` at `0`, and staff restock controls (`PATCH /api/ops/owner/menu/:itemId/stock`).
- **Indicative Prep Wait Estimates & Reorder**: Real-time `indicativeWaitMinutes` computed from active kitchen queue + prep minutes (clearly labeled as an indicative estimate), plus one-tap **Reorder** on past table orders.
- **Table Reservations**: Guests and Waiter/Owner staff can create reservations (`POST /api/reservations`) enforcing `partySize <= table.seats` (`400`) and 90-minute slot overlap conflict checks (`409`), with staff status transitions (`PENDING` -> `CONFIRMED` -> `SEATED` / `CANCELLED`).
- **Arcade (18 Games = 14 Native + 4 External Launches)**:
  - **Live Physical-Player Online Multiplayer (Socket.IO, server-authoritative, Lobby Ready -> 3s Countdown -> Play -> Ranked Scoreboard)**: *Chess* (2P), *Ludo* (2–4P), *Quiz Arena* (2–8P), *Word Scramble* (2–4P), *Reaction Rush* (2–4P), *Tic-Tac-Toe* (2P), *Connect Four* (2P), and *Rock Paper Scissors* (2P). Supports Table-Only isolation (`TABLE`) and Cross-Table rooms (`CROSS_TABLE`), scannable room invite QR codes, and active match restoration across refreshes.
  - **Solo / Local Pass & Play Native Games**: *Dots & Boxes*, *Guess the Price*, *Mystery Plate*, *Memory Match*, *Emoji Quiz*, *Sketch & Guess* (plus Solo Bot practice for Chess, Ludo, Quiz, Scramble, Reaction, TTT, Connect Four, and RPS).
  - **External Browser Launches**: *Lichess*, *Skribbl.io*, *Gartic Phone*, *TETR.IO* (open in new tab).
  - **Simulated / Sandbox Scope**: Seeded demo leaderboard/demo players/demo rooms and the `Sandbox Payment Simulator` (no real payment gateway) are explicitly labeled in the UI.
- **Public Table QR Guarantees**: Owner-generated Table QR codes (`PUBLIC_APP_URL` or Owner QR settings) enforce HTTPS public domains in production and block `localhost`, `127.0.0.1`, or private LAN IP URLs from being printed on customer tabletop signs.
- **Staff Operations & RBAC**: Protected `/ops/kitchen`, `/ops/waiter`, `/ops/owner`, and `/ops/owner/qr` routes using server-verified `Bearer` tokens (`STAFF_PASSCODE_*` env vars or one-time `scrypt` setup).

## Prerequisites

- **Node.js `>= 22.5.0`** (required for built-in `node:sqlite`) and `npm`.
- **Package manager**: This deployment package is standardized on npm. The previous `bun.lock` has been removed; Render and Vercel both use `npm install`, so neither deployment requires a missing `package-lock.json`. Running `npm install` locally will generate `package-lock.json`; commit that file if you want reproducible, lockfile-based installs later.
- **Git hygiene**: `.gitignore` excludes `.env` secrets, local SQLite database/WAL files, `node_modules`, build output, and AI Studio temporary artifacts. Production SQLite snapshots are stored in a private Supabase Storage bucket; the Render Free filesystem itself is ephemeral.

## Run Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure `.env`** (copy `.env.example` -> `.env`; set `GEMINI_API_KEY` for AI features and optionally `STAFF_PASSCODE_*`).
3. **Start dev server** (Express + Socket.IO + Vite on port `3000`):
   ```bash
   npm run dev
   ```
4. **Run typecheck & automated tests**:
   ```bash
   npm run lint
   npm test
   ```
5. **Production build & start**:
   ```bash
   npm run build
   npm start
   ```

## Free-Tier Production Deployment (Vercel + Render Free + Supabase Storage)

This deployment keeps the existing SQLite implementation intact. **It does not use Supabase PostgreSQL.** A relational PostgreSQL migration would require converting the application's synchronous `DatabaseSync` usage throughout the API and multiplayer modules. Instead, the Render Free service uses local SQLite while a compressed database snapshot is saved to a private Supabase Storage bucket and restored before the server opens the database.

### Free-tier limitations

- Render Free services sleep after 15 minutes without inbound HTTP or WebSocket traffic and may take about a minute to wake. Their filesystem is ephemeral and is discarded on spin-down, restarts, and redeploys.
- DineSync uploads a compressed SQLite snapshot at least every 2.5 seconds during database write activity and performs a final snapshot on graceful shutdown. An abrupt failure can lose the most recent few seconds of writes if the last upload has not completed.
- Run **one Render instance only**. This SQLite snapshot design is not safe for multiple backend instances or high-concurrency production workloads.
- Supabase Free currently includes 1 GB of file storage and 5 GB egress. Free projects can pause after a week of low activity. Check the current limits before the demonstration.
- Vercel Hobby is intended for personal, non-commercial projects. It is suitable only while this remains a non-commercial academic prototype; review Vercel's current terms if the project is used commercially.

### 1. Create the Supabase Storage bucket

1. Create a project at https://supabase.com/.
2. Open **Storage** and create a bucket named `dinesync-db-backups`.
3. Set the bucket to **Private** (do not make it public).
4. Leave file MIME restrictions disabled/default so the server can upload a compressed database snapshot.
5. Open **Project Settings -> API Keys** and copy the project URL and the **Secret key** (`sb_secret_...`). Keep the secret API key private; it must only be configured on Render.

The server uses the private Storage object `dinesync.sqlite.gz` in this bucket. It downloads that object before opening SQLite, then uploads new snapshots using the secret API key.

### 2. Deploy the backend on Render Free (`render.yaml` included)

1. Push this project to a private GitHub repository.
2. In Render, choose **New -> Blueprint** and select that repository. Render reads the included `render.yaml`.
3. Keep the service plan at `free`. Do not add a persistent disk; the free plan does not support one.
4. Set the following Blueprint environment variables when prompted:
   - `SUPABASE_URL` = Supabase project URL (for example `https://<project-ref>.supabase.co`)
   - `SUPABASE_SECRET_KEY` = project secret API key (`sb_secret_...`)
   - `PUBLIC_APP_URL` = Vercel website URL (fill in after deploying the frontend)
   - `CORS_ALLOWED_ORIGINS` = the same Vercel website origin (fill in after deploying the frontend)
   - `STAFF_PASSCODE_OWNER`, `STAFF_PASSCODE_KITCHEN`, `STAFF_PASSCODE_WAITER` = separate strong passcodes
   - `GEMINI_API_KEY` = optional; only needed for AI features
5. The included Blueprint sets `SUPABASE_STORAGE_BUCKET=dinesync-db-backups`, `SUPABASE_STORAGE_OBJECT=dinesync.sqlite.gz`, `DATABASE_PATH=./data/dinesync.sqlite`, and `REQUIRE_SUPABASE_BACKUP=true`.
6. Deploy. On the first startup, Supabase may report the not-yet-created snapshot as `NoSuchKey` (sometimes wrapped in HTTP 400). The current deployment package treats only this specific missing-object response as a first-deploy condition, creates the seeded database, and uploads its initial snapshot. A missing bucket, invalid secret, or permission error still fails startup. If you created the Render Blueprint from an earlier commit before this fix, push the updated project files to GitHub and trigger a new deploy.
7. Copy the Render service URL and test `https://<render-service>.onrender.com/api/health`.

### 3. Deploy the frontend on Vercel (`vercel.json` included)

1. Import the same GitHub repository into Vercel.
2. Select Vite, root directory `./`, build command `npm run build`, and output directory `dist`.
3. Deploy once to obtain the Vercel URL.
4. In **Vercel Project -> Settings -> Environment Variables**, set `VITE_API_BASE_URL=https://<your-render-service>.onrender.com` for Production.
5. Redeploy the Vercel project so the Vite build includes the backend URL.

### 4. Connect the two services

1. In Render -> service -> Environment, set `PUBLIC_APP_URL` and `CORS_ALLOWED_ORIGINS` to the exact Vercel production origin (no trailing slash).
2. Save/redeploy Render.
3. Open the Vercel website and verify owner/staff login, API data, and Socket.IO updates.

### 5. Generate production QR codes and test

1. Open the public Vercel website and sign in as Owner.
2. Go to **Owner -> QR & Wi-Fi Manager**.
3. Generate/print each table's 2-QR sign only after the public URL is configured.
4. Confirm each Table QR opens `https://<vercel-domain>/join/<unique-table-token>` and resolves the correct table.
5. Scan the same table QR on two phones. Verify separate Guest IDs and a shared dining session.
6. Place a test order and confirm it appears in Kitchen Display without refreshing.
7. Verify multiplayer from two separate phones.
8. Wait for/trigger a backend restart only after confirming that a recent snapshot was uploaded; check the logs for `[DineSync backup] Saved database snapshot` and confirm data is restored.

### 6. Required environment variable names

**Render only (never expose these in Vercel):**

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `SUPABASE_STORAGE_BUCKET=dinesync-db-backups`
- `SUPABASE_STORAGE_OBJECT=dinesync.sqlite.gz`
- `REQUIRE_SUPABASE_BACKUP=true`
- `PUBLIC_APP_URL`
- `CORS_ALLOWED_ORIGINS`
- `STAFF_PASSCODE_OWNER`, `STAFF_PASSCODE_KITCHEN`, `STAFF_PASSCODE_WAITER`
- `GEMINI_API_KEY` (optional)

**Vercel Production only:**

- `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`

The Vite variable is public by design because it contains only the API origin. Never put the Supabase secret API key or staff passcodes in Vercel frontend variables.

### Local development

Supabase snapshot backup is disabled locally unless `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set. Local DineSync continues to use `./data/dinesync.sqlite` as usual. Do not copy production secrets into a public repository.
