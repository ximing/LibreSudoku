import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { ApiError, Auth } from './auth.js';
import { transaction } from './db/pool.js';

const maxPayloadBytes = 5 * 1024 * 1024;
type SnapshotRow = { revision: string; schema_version: number; payload: unknown; checksum: string; device_name: string; updated_at: Date };
export function snapshotView(row?: SnapshotRow) {
  if (!row) return { exists: false, revision: 0, schemaVersion: 1, payload: null, checksum: '', deviceName: '', updatedAt: null };
  return { exists: true, revision: Number(row.revision), schemaVersion: row.schema_version, payload: row.payload, checksum: row.checksum, deviceName: row.device_name, updatedAt: row.updated_at.toISOString() };
}

export function syncRoutes(app: FastifyInstance, pool: pg.Pool, auth: Auth) {
  const guard = async (request: FastifyRequest) => { await auth.authenticate(request); };
  app.get('/api/v1/sync/snapshot', { preHandler: guard }, async request => {
    const result = await pool.query('SELECT * FROM cloud_saves WHERE user_id=$1', [auth.id(request)]);
    return snapshotView(result.rows[0]);
  });
  app.put('/api/v1/sync/snapshot', { preHandler: guard, bodyLimit: maxPayloadBytes + 64 * 1024 }, async request => {
    const body = z.object({
      baseRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      schemaVersion: z.number().int().positive().max(2147483647),
      payload: z.record(z.string(), z.unknown()), checksum: z.string().trim().min(1).max(256),
      deviceName: z.string().trim().max(128).default(''), force: z.boolean().default(false),
    }).strict().parse(request.body);
    const payload = JSON.stringify(body.payload);
    if (Buffer.byteLength(payload) > maxPayloadBytes) throw new ApiError(413, 'payload_too_large', 'Cloud payload must not exceed 5 MiB');
    return transaction(pool, async client => {
      // Lock the account, including when no snapshot exists yet: concurrent first
      // uploads and all subsequent writes have the same serialization point.
      const owner = await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [auth.id(request)]);
      if (!owner.rowCount) throw new ApiError(401, 'unauthorized', 'Account no longer exists');
      const existing = await client.query('SELECT * FROM cloud_saves WHERE user_id=$1', [auth.id(request)]);
      const row = existing.rows[0] as SnapshotRow | undefined;
      if (row && !body.force && body.baseRevision !== Number(row.revision)) throw new ApiError(409, 'revision_conflict', 'A newer cloud save exists; merge or explicitly force an overwrite', { serverSnapshot: snapshotView(row) });
      const result = await client.query(`INSERT INTO cloud_saves(user_id,schema_version,payload,checksum,device_name) VALUES($1,$2,$3::jsonb,$4,$5)
        ON CONFLICT(user_id) DO UPDATE SET schema_version=EXCLUDED.schema_version,payload=EXCLUDED.payload,checksum=EXCLUDED.checksum,device_name=EXCLUDED.device_name,revision=cloud_saves.revision+1,updated_at=NOW() RETURNING *`, [auth.id(request), body.schemaVersion, payload, body.checksum, body.deviceName]);
      return snapshotView(result.rows[0]);
    });
  });
}
