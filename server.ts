import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDineSyncApp } from './server/app';
import { SupabaseSqliteBackup, observeSqliteWrites } from './server/supabaseSqliteBackup';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getCliFlag(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

const PORT = Number(process.env.PORT || getCliFlag('--port')) || 3000;
const HOST = process.env.HOST || getCliFlag('--host') || '0.0.0.0';

async function startServer() {
  const databasePath = path.resolve(process.env.DATABASE_PATH || './data/dinesync.sqlite');
  const backupStore = new SupabaseSqliteBackup({ databasePath });
  backupStore.assertConfigured();
  await backupStore.restoreBeforeOpen();

  const { app, httpServer, close, db } = createDineSyncApp({ dbPath: databasePath });
  if (backupStore.enabled) {
    backupStore.bindDatabase(db);
    observeSqliteWrites(db, () => backupStore.schedule());
    // Persist the seeded database on first deployment as well as restored state.
    await backupStore.flush();
  }
  let viteInstance: { close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true, hmr: false },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteInstance = vite;
        return vite;
      });

    vitePromise.catch((err) => {
      console.error('Failed to initialize Vite dev middleware:', err);
    });

    app.use((req, res, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distPath = path.join(__dirname, 'dist');
    if (!fs.existsSync(path.join(distPath, 'index.html'))) {
      console.warn('Warning: dist/index.html not found. Run "npm run build" before starting production server.');
    }
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`DineSync server listening on http://${HOST}:${PORT}`);
  });

  const shutdown = async () => {
    try {
      await backupStore.flush();
    } catch (err) {
      console.error('[DineSync backup] Final snapshot failed during shutdown:', err);
    }
    try {
      await viteInstance?.close();
    } catch {
      // ignore close errors during shutdown
    }
    try {
      await close();
    } catch {
      // ignore close errors during shutdown
    }
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Fatal error starting DineSync server:', err);
  process.exit(1);
});
