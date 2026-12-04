import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { DatabaseSync } from 'node:sqlite';

type BackupOptions = {
  databasePath: string;
  supabaseUrl?: string;
  supabaseSecretKey?: string;
  serviceRoleKey?: string; // Backward compatibility for legacy Supabase projects.
  bucket?: string;
  objectPath?: string;
  required?: boolean;
  debounceMs?: number;
};

/**
 * Stores compressed SQLite snapshots in a private Supabase Storage bucket.
 * This keeps the existing synchronous SQLite application intact while
 * allowing a Render Free instance to restore its database after its
 * ephemeral filesystem is discarded.
 *
 * This is a single-instance demo persistence strategy, not a substitute for
 * a relational PostgreSQL migration or a multi-instance production database.
 */
export class SupabaseSqliteBackup {
  private readonly databasePath: string;
  private readonly supabaseUrl: string;
  private readonly supabaseSecretKey: string;
  private readonly bucket: string;
  private readonly objectPath: string;
  private readonly required: boolean;
  private readonly debounceMs: number;
  private database: DatabaseSync | null = null;
  private timer: NodeJS.Timeout | null = null;
  private uploadPromise: Promise<void> | null = null;
  private revision = 1;
  private persistedRevision = 0;
  private disabled = false;

  constructor(options: BackupOptions) {
    this.databasePath = path.resolve(options.databasePath);
    this.supabaseUrl = (options.supabaseUrl ?? process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
    this.supabaseSecretKey =
      options.supabaseSecretKey ??
      process.env.SUPABASE_SECRET_KEY ??
      options.serviceRoleKey ??
      process.env.SUPABASE_SERVICE_ROLE_KEY ??
      '';
    this.bucket = options.bucket ?? process.env.SUPABASE_STORAGE_BUCKET ?? 'dinesync-db-backups';
    this.objectPath = options.objectPath ?? process.env.SUPABASE_STORAGE_OBJECT ?? 'dinesync.sqlite.gz';
    this.required = options.required ?? process.env.REQUIRE_SUPABASE_BACKUP === 'true';
    this.debounceMs = options.debounceMs ?? 2500;
    this.disabled = !(this.supabaseUrl && this.supabaseSecretKey);
  }

  get enabled(): boolean {
    return !this.disabled;
  }

  assertConfigured(): void {
    if (this.required && this.disabled) {
      throw new Error(
        'Supabase backup is required but SUPABASE_URL or SUPABASE_SECRET_KEY is missing. Configure both on Render before starting DineSync.'
      );
    }
  }

  bindDatabase(database: DatabaseSync): void {
    this.database = database;
  }

  private storageUrl(mode: 'upload' | 'download'): string {
    const encodedPath = this.objectPath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    const endpoint = mode === 'download' ? 'authenticated' : '';
    const endpointPart = endpoint ? `/${endpoint}` : '';
    return `${this.supabaseUrl}/storage/v1/object${endpointPart}/${encodeURIComponent(this.bucket)}/${encodedPath}`;
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      apikey: this.supabaseSecretKey,
      Authorization: `Bearer ${this.supabaseSecretKey}`,
      ...extra,
    };
  }

  /** Restore the last successful snapshot before SQLite is opened. */
  async restoreBeforeOpen(): Promise<boolean> {
    this.assertConfigured();
    if (this.disabled) return false;

    const response = await fetch(this.storageUrl('download'), {
      method: 'GET',
      headers: this.authHeaders(),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      let storageError: { statusCode?: string | number; error?: string; message?: string; code?: string } | null = null;
      try {
        storageError = JSON.parse(detail) as typeof storageError;
      } catch {
        // Supabase Storage can return plain-text errors on some gateways.
      }

      // Supabase Storage commonly wraps a missing object as HTTP 400 while
      // returning a structured NoSuchKey / not_found / 404 payload. This is
      // normal on the very first deploy: there is no snapshot to restore yet.
      // Do not treat NoSuchBucket, permission errors, or other 400 responses
      // as an empty database; those must still stop startup.
      const isMissingSnapshotObject =
        storageError?.code === 'NoSuchKey' ||
        (String(storageError?.statusCode ?? '') === '404' &&
          storageError?.error === 'not_found' &&
          /object not found/i.test(storageError?.message ?? ''));

      if (isMissingSnapshotObject) {
        console.info(
          '[DineSync backup] No previous database snapshot found in Supabase Storage; a fresh demo database will be created and its initial snapshot uploaded.'
        );
        return false;
      }

      throw new Error(
        `Could not restore the DineSync database from Supabase Storage (${response.status}): ${detail.slice(0, 400)}`
      );
    }

    const compressed = Buffer.from(await response.arrayBuffer());
    let sqliteBytes: Buffer;
    try {
      sqliteBytes = gunzipSync(compressed);
    } catch {
      throw new Error('The Supabase backup object is not a valid gzip-compressed DineSync SQLite snapshot.');
    }

    const sqliteHeader = Buffer.from('SQLite format 3\0', 'binary');
    if (sqliteBytes.length < sqliteHeader.length || !sqliteBytes.subarray(0, sqliteHeader.length).equals(sqliteHeader)) {
      throw new Error('The restored Supabase object is not a valid SQLite database file.');
    }

    await fs.mkdir(path.dirname(this.databasePath), { recursive: true });
    // Remove stale WAL sidecars before replacing the database snapshot.
    await fs.rm(`${this.databasePath}-wal`, { force: true });
    await fs.rm(`${this.databasePath}-shm`, { force: true });
    const temporaryPath = `${this.databasePath}.restore-${process.pid}.tmp`;
    await fs.writeFile(temporaryPath, sqliteBytes);
    await fs.rename(temporaryPath, this.databasePath);
    console.info(`[DineSync backup] Restored ${sqliteBytes.length.toLocaleString()} bytes from Supabase Storage.`);
    return true;
  }

  /** Mark the database dirty and coalesce rapid updates into one snapshot. */
  schedule(): void {
    if (this.disabled) return;
    this.revision += 1;
    // Do not reset an active timer: continuous traffic must still produce
    // periodic snapshots instead of postponing persistence forever.
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush().catch((error: unknown) => {
        console.error('[DineSync backup] Snapshot upload failed; retrying:', error);
        this.scheduleRetry();
      });
    }, this.debounceMs);
    this.timer.unref?.();
  }

  private scheduleRetry(): void {
    if (this.disabled || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush().catch((error: unknown) => {
        console.error('[DineSync backup] Retry failed:', error);
        this.scheduleRetry();
      });
    }, 15_000);
    this.timer.unref?.();
  }

  /** Flush all known database writes to Supabase Storage. */
  async flush(): Promise<void> {
    if (this.disabled) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.uploadPromise) {
      await this.uploadPromise;
      if (this.persistedRevision < this.revision) return this.flush();
      return;
    }
    if (this.persistedRevision >= this.revision && this.revision > 0) return;

    this.uploadPromise = this.uploadLatestSnapshot();
    try {
      await this.uploadPromise;
    } finally {
      this.uploadPromise = null;
    }

    if (this.persistedRevision < this.revision) return this.flush();
  }

  private async uploadLatestSnapshot(): Promise<void> {
    const targetRevision = this.revision;
    if (this.database) {
      // WAL must be checkpointed so the uploaded main database file is self-contained.
      const checkpoint = this.database.prepare('PRAGMA wal_checkpoint(TRUNCATE);').get() as
        | { busy?: number; log?: number; checkpointed?: number }
        | undefined;
      if (checkpoint?.busy) {
        throw new Error('SQLite WAL checkpoint is busy; the snapshot will be retried after the current transaction finishes.');
      }
    }

    // Read synchronously after checkpointing so no request can write to SQLite mid-copy.
    const sqliteBytes = fsSync.readFileSync(this.databasePath);
    const sqliteHeader = Buffer.from('SQLite format 3\0', 'binary');
    if (sqliteBytes.length < sqliteHeader.length || !sqliteBytes.subarray(0, sqliteHeader.length).equals(sqliteHeader)) {
      throw new Error('Local DineSync database is not a valid SQLite file; snapshot was not uploaded.');
    }

    const compressed = gzipSync(sqliteBytes, { level: 6 });
    const response = await fetch(this.storageUrl('upload'), {
      method: 'POST',
      headers: this.authHeaders({
        'Content-Type': 'application/gzip',
        'Content-Length': String(compressed.byteLength),
        'x-upsert': 'true',
        'cache-control': 'no-store',
      }),
      body: compressed,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `Could not upload the DineSync database snapshot to Supabase Storage (${response.status}): ${detail.slice(0, 400)}`
      );
    }

    this.persistedRevision = targetRevision;
    console.info(
      `[DineSync backup] Saved database snapshot (${sqliteBytes.length.toLocaleString()} bytes; ${compressed.length.toLocaleString()} bytes compressed).`
    );
  }
}

/**
 * Instrument the built-in synchronous SQLite object. Existing application
 * queries remain unchanged; every prepared statement .run() and mutating
 * db.exec() schedules a durable snapshot.
 */
export function observeSqliteWrites(database: DatabaseSync, onWrite: () => void): void {
  const originalPrepare = database.prepare.bind(database);
  Object.defineProperty(database, 'prepare', {
    configurable: true,
    value: (sql: string) => {
      const statement = originalPrepare(sql);
      const originalRun = statement.run.bind(statement);
      Object.defineProperty(statement, 'run', {
        configurable: true,
        value: (...args: unknown[]) => {
          const result = (originalRun as (...params: unknown[]) => unknown)(...args);
          onWrite();
          return result;
        },
      });
      return statement;
    },
  });

  const originalExec = database.exec.bind(database);
  Object.defineProperty(database, 'exec', {
    configurable: true,
    value: (sql: string) => {
      const result = originalExec(sql);
      if (/\b(CREATE|DROP|ALTER|INSERT|UPDATE|DELETE|REPLACE|VACUUM|REINDEX)\b/i.test(sql)) {
        onWrite();
      }
      return result;
    },
  });
}
