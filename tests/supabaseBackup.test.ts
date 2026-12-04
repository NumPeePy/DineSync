import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SupabaseSqliteBackup, observeSqliteWrites } from '../server/supabaseSqliteBackup';

describe('Supabase SQLite snapshot persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });


  it('fails startup when the Supabase bucket is missing instead of treating it as an empty database', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { statusCode: '404', error: 'not_found', message: 'Bucket not found', code: 'NoSuchBucket' },
          { status: 400 }
        )
      )
    );

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dinesync-missing-bucket-test-'));
    try {
      const backup = new SupabaseSqliteBackup({
        databasePath: path.join(tempDir, 'database.sqlite'),
        supabaseUrl: 'https://example.supabase.co',
        serviceRoleKey: 'test-service-role-key',
        bucket: 'dinesync-db-backups',
      });

      await expect(backup.restoreBeforeOpen()).rejects.toThrow('Could not restore the DineSync database');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('uploads a compressed SQLite snapshot and restores it on a fresh instance', async () => {
    const objects = new Map<string, Buffer>();
    const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const objectKey = 'dinesync-db-backups/dinesync.sqlite.gz';

      if (method === 'GET') {
        const saved = objects.get(objectKey);
        return saved
          ? new Response(new Uint8Array(saved), { status: 200 })
          : Response.json(
              { statusCode: '404', error: 'not_found', message: 'Object not found', code: 'NoSuchKey' },
              { status: 400 }
            );
      }

      if (method === 'POST') {
        const body = init?.body;
        if (!(body instanceof Uint8Array)) throw new Error('Expected a binary snapshot upload.');
        objects.set(objectKey, Buffer.from(body));
        return Response.json({ Key: objectKey }, { status: 200 });
      }

      return new Response(`Unexpected request: ${method} ${url}`, { status: 405 });
    });
    vi.stubGlobal('fetch', mockFetch);

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dinesync-snapshot-test-'));
    const firstPath = path.join(tempDir, 'first.sqlite');
    const secondPath = path.join(tempDir, 'restored.sqlite');
    let db: DatabaseSync | null = null;

    try {
      const firstBackup = new SupabaseSqliteBackup({
        databasePath: firstPath,
        supabaseUrl: 'https://example.supabase.co',
        serviceRoleKey: 'test-service-role-key',
        bucket: 'dinesync-db-backups',
      });

      expect(await firstBackup.restoreBeforeOpen()).toBe(false);
      db = new DatabaseSync(firstPath);
      db.exec('PRAGMA journal_mode = WAL; CREATE TABLE demo (id INTEGER PRIMARY KEY, value TEXT NOT NULL);');
      firstBackup.bindDatabase(db);
      observeSqliteWrites(db, () => firstBackup.schedule());
      db.prepare('INSERT INTO demo (value) VALUES (?)').run('QR guest and table data');
      await firstBackup.flush();
      db.close();
      db = null;

      const secondBackup = new SupabaseSqliteBackup({
        databasePath: secondPath,
        supabaseUrl: 'https://example.supabase.co',
        serviceRoleKey: 'test-service-role-key',
        bucket: 'dinesync-db-backups',
      });

      expect(await secondBackup.restoreBeforeOpen()).toBe(true);
      const restoredDb = new DatabaseSync(secondPath);
      const row = restoredDb.prepare('SELECT value FROM demo WHERE id = 1').get() as { value: string };
      expect(row.value).toBe('QR guest and table data');
      restoredDb.close();
      expect(objects.size).toBe(1);
    } finally {
      try {
        db?.close();
      } catch {
        // Ignore cleanup errors if the test already closed the database.
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
