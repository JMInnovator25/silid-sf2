import { limitAuth } from '../lib/rate-limit';
import { createHash } from 'node:crypto';
import { type Pool, type PoolClient } from 'pg';
import { z } from 'zod';
import type { HttpRequest, HttpResponseInit } from '@azure/functions';
import { withCors } from '../lib/http';

export function failure(status: number, code: string, message: string): HttpResponseInit {
  return { status, jsonBody: { error: { code, message } } };
}

export async function payload(req: HttpRequest): Promise<unknown> {
  try { return await req.json(); } catch { return null; }
}

export async function transaction<T>(db: Pool, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export function tokenDigest(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

const verification = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export function verifyHandler(db: Pool) {
  return withCors('POST', async req => {
    const raw = await payload(req);
    const limited = await limitAuth(db, req, 'verify', raw);
    if (limited) return limited;
    const body = verification.safeParse(raw);
    const invalid = failure(400, 'invalid_verification', 'The verification link is invalid or expired.');
    if (!body.success) return invalid;
    try {
      return await transaction(db, async client => {
        const found = await client.query(`
          UPDATE email_verifications SET used_at = now()
          WHERE token_digest = $1 AND used_at IS NULL AND expires_at > clock_timestamp()
          RETURNING user_id`, [tokenDigest(body.data.token)]);
        if (!found.rowCount) return invalid;
        const id = found.rows[0].user_id;
        const updated = await client.query(`
          UPDATE users SET verified_at = now()
          WHERE id = $1 AND verified_at IS NULL AND status = 'active'`, [id]);
        if (!updated.rowCount) return invalid;
        await client.query("INSERT INTO audit_log(actor_id,action,target_type,target_id) VALUES ($1,'verify','user',$2)", [id, id]);
        return { status: 204 };
      });
    } catch {
      return failure(503, 'verification_unavailable', 'Please try verification again later.');
    }
  });
}
