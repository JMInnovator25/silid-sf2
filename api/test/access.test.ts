import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { HttpRequest, InvocationContext } from '@azure/functions';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { canReadSchool, type Role } from '../src/lib/access';
import { notFound, withSession } from '../src/lib/http';

const origin = 'https://jminnovator25.github.io';
const ctx = new InvocationContext();
const schema = 'access_' + randomUUID().replaceAll('-', '');
const schoolA = '00000000-0000-4000-8000-000000000001';
const schoolB = '00000000-0000-4000-8000-000000000002';
const roles: Role[] = ['teacher', 'school_admin', 'district_admin'];
const db = new Pool({ connectionString: process.env.DATABASE_URL, options: '-c search_path=' + schema });
let created = false;

beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the test database.');
  await db.query('CREATE SCHEMA ' + schema);
  created = true;
  await db.query(readFileSync('migrations/001.up.sql', 'utf8'));
});
afterAll(async () => {
  try { if (created) await db.query('DROP SCHEMA ' + schema + ' CASCADE'); }
  finally { await db.end(); }
});

async function session(role: Role) {
  const token = randomBytes(32).toString('base64url');
  const user = await db.query(`INSERT INTO users
    (full_name,email,password_hash,role,school_id,verified_at)
    VALUES ('Fixture',$1,'fixture',$2,$3,now()) RETURNING id`,
    [randomUUID() + '@example.invalid', role, role === 'district_admin' ? null : schoolA]);
  const userId = user.rows[0].id;
  await db.query('INSERT INTO sessions (user_id,token_digest) VALUES ($1,$2)',
    [userId, createHash('sha256').update(token).digest()]);
  return { token, userId };
}

function request(method: string, headers: Record<string, string> = {}) {
  return new HttpRequest({ method, url: 'https://api.example.test/api/files', headers });
}

test.each(roles)('%s reads only its permitted school scope', async role => {
  const { token } = await session(role);
  for (const school of [schoolA, schoolB]) {
    const route = withSession(db, 'GET', roles, (_req, _ctx, user) =>
      canReadSchool(user, school) ? { status: 200 } : notFound());
    const response = await route(request('GET', { Origin: origin, Authorization: 'Bearer ' + token }), ctx);
    expect(response.status).toBe(school === schoolA || role === 'district_admin' ? 200 : 404);
    expect(new Headers(response.headers).get('access-control-allow-origin')).toBe(origin);
  }
});

test.each([null, 'Basic abc', 'Bearer short', 'Bearer ' + 'x'.repeat(43)])('invalid credentials return 401', async header => {
  const handler = vi.fn();
  const route = withSession(db, 'GET', roles, handler);
  const response = await route(request('GET', header ? { Authorization: header } : {}), ctx);
  expect(response.status).toBe(401);
  expect(handler).not.toHaveBeenCalled();
});

test.each([
  "UPDATE sessions SET last_seen_at=now()-interval '8 hours', created_at=now()-interval '9 hours' WHERE user_id=$1",
  "UPDATE sessions SET created_at=now()-interval '7 days' WHERE user_id=$1",
  'UPDATE sessions SET revoked_at=now() WHERE user_id=$1',
  "UPDATE users SET status='deactivated' WHERE id=$1",
  'UPDATE users SET verified_at=NULL WHERE id=$1'
])('ineligible session is denied: %s', async update => {
  const { userId, token } = await session('teacher');
  await db.query(update, [userId]);
  const route = withSession(db, 'GET', roles, () => ({ status: 200 }));
  expect((await route(request('GET', { Authorization: 'Bearer ' + token }), ctx)).status).toBe(401);
});

test('district-only operation rejects both school roles and allows the district admin', async () => {
  for (const role of roles) {
    const { token } = await session(role);
    const route = withSession(db, 'POST', ['district_admin'], () => ({ status: 204 }));
    expect((await route(request('POST', { Authorization: 'Bearer ' + token }), ctx)).status)
      .toBe(role === 'district_admin' ? 204 : 403);
  }
});

test('preflight validates exact origin, headers and method before authentication', async () => {
  const handler = vi.fn();
  const route = withSession(db, 'POST', roles, handler);
  const headers = { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type' };
  const allowed = await route(request('OPTIONS', headers), ctx);
  expect(allowed.status).toBe(204);
  expect(new Headers(allowed.headers).get('access-control-allow-credentials')).toBeNull();
  expect(new Headers(allowed.headers).get('access-control-allow-headers')).toContain('Authorization');
  for (const override of [{ origin: origin + '.example' }, { 'access-control-request-method': 'DELETE' },
    { 'access-control-request-headers': 'X-Unknown' }]) {
    expect((await route(request('OPTIONS', { ...headers, ...override }), ctx)).status).toBe(403);
  }
  const denied = await route(request('POST', { origin: 'null' }), ctx);
  expect(denied.status).toBe(403);
  expect(new Headers(denied.headers).get('access-control-allow-origin')).toBeNull();
  expect(handler).not.toHaveBeenCalled();
});
