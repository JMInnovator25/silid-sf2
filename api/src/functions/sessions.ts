import { limitAuth } from '../lib/rate-limit';
import { randomBytes } from 'node:crypto';
import { type Pool } from 'pg';
import * as argon2 from 'argon2';
import { z } from 'zod';
import { withCors, withSession } from '../lib/http';
import { failure, payload, tokenDigest, transaction } from './verify';

const dummyHash = '$argon2id$v=19$m=65536,t=3,p=4$qKmxg2d/tRqij/X/nDTzZg$i5HT31Py7Kq9dswI0eeEyPlx/PDNiCMPicQhpLhf+JQ';
const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(256)
});
const roles = ['teacher', 'school_admin', 'district_admin'] as const;

export function loginHandler(db: Pool) {
  return withCors('POST', async req => {
    const raw = await payload(req);
    const limited = await limitAuth(db, req, 'login', raw);
    if (limited) return limited;
    const parsed = credentials.safeParse(raw);
    if (!parsed.success) return failure(400, 'invalid_login', 'Enter your email and password.');
    const invalid = failure(401, 'invalid_credentials', 'Email or password is incorrect.');
    try {
      const found = await db.query('SELECT id,password_hash FROM users WHERE email=$1', [parsed.data.email]);
      const user = found.rows[0];
      const matches = await argon2.verify(user?.password_hash ?? dummyHash, parsed.data.password);
      if (!user || !matches) return invalid;
      return await transaction(db, async client => {
        const active = await client.query(`
          SELECT id FROM users WHERE id=$1 AND password_hash=$2 AND verified_at IS NOT NULL
          AND status='active' FOR SHARE`, [user.id, user.password_hash]);
        if (!active.rowCount) return failure(403, 'account_unavailable', 'This account cannot sign in.');
        const token = randomBytes(32).toString('base64url');
        const session = await client.query('INSERT INTO sessions(user_id,token_digest) VALUES ($1,$2) RETURNING id',
          [user.id, tokenDigest(token)]);
        await client.query("INSERT INTO audit_log(actor_id,action,target_type,target_id) VALUES ($1,'login','session',$2)",
          [user.id, session.rows[0].id]);
        return { status: 200, headers: { 'Cache-Control': 'no-store' }, jsonBody: { token } };
      });
    } catch {
      return failure(503, 'login_unavailable', 'Please try signing in again later.');
    }
  });
}

export function meHandler(db: Pool) {
  return withSession(db, 'GET', roles, async (_req, _ctx, user) => {
    const result = await db.query(`SELECT id,full_name AS name,school_id AS "schoolId",role FROM users
      WHERE id=$1 AND status='active' AND verified_at IS NOT NULL`, [user.userId]);
    if (!result.rowCount) return failure(401, 'unauthorized', 'A valid session is required.');
    return { status: 200, headers: { 'Cache-Control': 'no-store' }, jsonBody: result.rows[0] };
  });
}

export function logoutHandler(db: Pool) {
  return withSession(db, 'POST', roles, async (_req, _ctx, user) =>
    transaction(db, async client => {
      const revoked = await client.query('UPDATE sessions SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL', [user.sessionId]);
      if (revoked.rowCount) await client.query(
        "INSERT INTO audit_log(actor_id,action,target_type,target_id) VALUES ($1,'logout','session',$2)",
        [user.userId, user.sessionId]);
      return { status: 204 };
    }));
}
