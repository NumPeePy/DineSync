# DineSync Deployment Configuration

This package targets a no-card academic demo deployment:

- **Vercel Hobby** for the static React/Vite frontend.
- **Render Free** for Express + Socket.IO.
- **Supabase Free Storage** for compressed SQLite snapshots and recovery.

## Important architecture clarification

The application currently uses Node.js `DatabaseSync` and synchronous SQLite calls extensively in `server/db.ts`, `server/app.ts`, and `server/multiplayer.ts`. Supabase PostgreSQL cannot be substituted by changing a connection string. Doing that properly requires a wide async database-layer migration and testing of all API and multiplayer operations.

To preserve the existing behavior and minimize risk to the prototype, this package retains SQLite locally on the single Render instance and stores compressed snapshots in a **private Supabase Storage bucket**. This is not a PostgreSQL migration and should not be treated as a multi-instance production architecture.

## Changes made for the free deployment

1. Changed Render service plan from `starter` to `free`.
2. Removed the persistent disk declaration because Render Free does not support persistent disks.
3. Changed `DATABASE_PATH` to `./data/dinesync.sqlite` on the ephemeral service filesystem.
4. Added `server/supabaseSqliteBackup.ts` to restore the last compressed SQLite snapshot from a private Supabase Storage bucket before opening the database.
5. Added debounced snapshot uploads after SQLite writes, a WAL checkpoint before upload, gzip compression, and a graceful-shutdown flush.
6. Added a required-backup guard for Render so a missing Supabase URL/secret API key does not silently launch a non-persistent service.
7. Added Supabase Storage environment variables to `render.yaml` and `.env.example`.
8. Updated README instructions and caveats for Render Free sleep/ephemeral storage, Supabase Storage limits, and Vercel Hobby scope.
9. Retained the existing API, table QR token flow, guest IDs, dining sessions, Socket.IO, and multiplayer business logic.

## Supabase setup

Create a private bucket called `dinesync-db-backups`. The server writes one object: `dinesync.sqlite.gz`. Configure `SUPABASE_URL` and `SUPABASE_SECRET_KEY` on Render only. Never add the secret API key to the frontend or commit it to Git.

## Render environment

`render.yaml` sets `plan: free`, uses `DATABASE_PATH=./data/dinesync.sqlite`, and sets `REQUIRE_SUPABASE_BACKUP=true`. Render's filesystem is ephemeral, so the external snapshot is mandatory.

## Snapshot consistency and limitations

- SQLite WAL is checkpointed before each snapshot upload.
- Writes are coalesced into uploads after 2.5 seconds of inactivity.
- Graceful SIGTERM/SIGINT shutdown attempts one final flush.
- A sudden process crash, platform termination, or failed Supabase upload can lose writes since the last completed snapshot. Check Render logs for successful snapshot messages.
- Use one Render instance only. Multiple instances would each have independent local SQLite files and are not supported by this backup design.
- This design is acceptable for a short college prototype/demo, not for a business-critical production system.

## Verification

Run locally:

```bash
npm install
npm run lint
npm test
npm run build
```

Then deploy the Render backend and Vercel frontend following the updated README. The packaging environment could not fetch packages from npm, so a complete dependency install/build could not be performed here.


## First-deploy Supabase snapshot fix

Supabase Storage can return HTTP 400 with `{ statusCode: "404", error: "not_found", message: "Object not found", code: "NoSuchKey" }` when the backup object does not exist yet. The backend now recognizes that exact missing-object response as a normal first deployment, creates its seeded SQLite database, and uploads the first snapshot. Missing buckets (`NoSuchBucket`), invalid credentials, and other storage errors still fail closed. A regression test covers both cases.

## First-deploy Supabase `NoSuchKey` fix (December 4, 2026)

The initial Render logs showed Supabase Storage responding with HTTP 400 and a structured error payload containing `statusCode: "404"`, `error: "not_found"`, `message: "Object not found"`, and `code: "NoSuchKey"`. This is the expected result when the configured bucket exists but the database snapshot object has not been created yet.

`server/supabaseSqliteBackup.ts` now recognizes this specific missing-object response as a normal first deployment. It allows the seeded SQLite database to be created and the server startup flow immediately uploads the initial snapshot. Other Storage errors, including `NoSuchBucket`, incorrect credentials, and permission failures, continue to stop startup.

A regression test now verifies both the normal first-deploy `NoSuchKey` response and that a missing bucket still fails. The first-boot → upload snapshot → restore on next boot flow was also exercised locally using a mocked Storage endpoint.
