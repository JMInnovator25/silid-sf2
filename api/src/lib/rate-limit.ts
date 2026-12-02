import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { Pool } from 'pg';
import type { HttpRequest, HttpResponseInit } from '@azure/functions';

function clientIp(req: HttpRequest): string {
  // The Azure ingress must append/overwrite the trusted rightmost hop.
  const hop = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? '';
  const ip = hop.match(/^\[([^\]]+)\](?::\d+)?$/)?.[1] ??
    (isIP(hop) ? hop : hop.replace(/:\d+$/, ''));
  if (isIP(ip) === 6) return new URL('http://[' + ip + ']').hostname;
  return isIP(ip) ? ip : 'unknown';
}

export async function limitAuth(db: Pool, req: HttpRequest, route: 'signup' | 'verify' | 'login',
  body: unknown): Promise<HttpResponseInit | undefined> {
  const data = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  let email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  try {
    if (route === 'verify') {
      email = '';
      if (typeof data.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(data.token)) {
        const digest = createHash('sha256').update(data.token).digest();
        const found = await db.query('SELECT email FROM users JOIN email_verifications ON user_id=users.id WHERE token_digest=$1', [digest]);
        email = found.rows[0]?.email ?? '';
      }
    }
    const bucket = createHash('sha256').update(JSON.stringify([route, clientIp(req), email])).digest();
    await db.query('DELETE FROM auth_rate_limits WHERE expires_at <= statement_timestamp()');
    const result = await db.query(`
      INSERT INTO auth_rate_limits(bucket, attempts, expires_at) VALUES ($1,1,statement_timestamp()+interval '15 minutes')
      ON CONFLICT (bucket) DO UPDATE SET
        attempts=CASE WHEN auth_rate_limits.expires_at <= statement_timestamp() THEN 1 ELSE least(11,auth_rate_limits.attempts+1) END,
        expires_at=CASE WHEN auth_rate_limits.expires_at <= statement_timestamp() THEN excluded.expires_at ELSE auth_rate_limits.expires_at END
      RETURNING attempts, greatest(1,ceil(extract(epoch FROM expires_at-statement_timestamp())))::int AS retry`, [bucket]);
    if (result.rows[0].attempts > 10) return { status: 429, headers: { 'Retry-After': String(result.rows[0].retry) },
      jsonBody: { error: { code: 'rate_limited', message: 'Too many attempts. Please try again later.' } } };
  } catch {
    return { status: 503, jsonBody: { error: { code: 'auth_unavailable', message: 'Please try again later.' } } };
  }
}
