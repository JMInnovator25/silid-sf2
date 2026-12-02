import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { HttpRequest, InvocationContext } from '@azure/functions';
import { beforeAll, afterAll, expect, test } from 'vitest';
import { loginHandler, logoutHandler, meHandler } from '../src/functions/sessions';
import { tokenDigest } from '../src/functions/verify';

const schema = 'sessions_' + randomUUID().replaceAll('-', '');
const db = new Pool({ connectionString: process.env.DATABASE_URL, options: '-c search_path=' + schema });
const ctx = new InvocationContext();
const password = 'fixture password';
let hash: string;
beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the test database.');
  await db.query('CREATE SCHEMA ' + schema);
  await db.query(readFileSync('migrations/001.up.sql', 'utf8'));
  await db.query(readFileSync('migrations/002.up.sql', 'utf8'));
  hash = await argon2.hash(password);
});
afterAll(async () => {
  try { await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); } finally { await db.end(); }
});
function request(method: string, token?: string, body?: unknown) {
  return new HttpRequest({ method, url: 'https://example.invalid', headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: body ? { string: JSON.stringify(body) } : undefined });
}
async function fixture(role: string) {
  const email = randomUUID() + '@deped.gov.ph';
  await db.query(`INSERT INTO users(full_name,email,password_hash,role,school_id,verified_at)
    SELECT 'Fixture',$1,$2,$3,id,now() FROM schools LIMIT 1`, [email, hash, role]);
  return email;
}
test.each(['teacher','school_admin','district_admin'])('%s can login, restore and revoke', async role => {
  const email = await fixture(role);
  const result = await loginHandler(db)(request('POST', undefined, { email, password }), ctx);
  expect(result.status).toBe(200);
  const { token } = result.jsonBody;
  expect(Buffer.from(token,'base64url')).toHaveLength(32);
  expect((await db.query('SELECT id FROM sessions WHERE token_digest=$1', [tokenDigest(token)])).rowCount).toBe(1);
  expect((await meHandler(db)(request('GET', token), ctx)).jsonBody).toMatchObject({ role, name: 'Fixture' });
  expect((await logoutHandler(db)(request('POST', token), ctx)).status).toBe(204);
  expect((await meHandler(db)(request('GET', token), ctx)).status).toBe(401);
  expect((await db.query('SELECT action FROM audit_log JOIN users ON actor_id=users.id WHERE email=$1 ORDER BY audit_log.id', [email])).rows)
    .toEqual([{ action: 'login' }, { action: 'logout' }]);
});
test('denies anonymous access, incorrect passwords and unavailable accounts', async () => {
  expect((await meHandler(db)(request('GET'),ctx)).status).toBe(401);
  expect((await logoutHandler(db)(request('POST'),ctx)).status).toBe(401);
  const email = await fixture('teacher');
  const login = (candidate: string) => loginHandler(db)(request('POST', undefined, { email, password: candidate }),ctx);
  expect((await login('incorrect')).status).toBe(401);
  await db.query('UPDATE users SET verified_at=NULL WHERE email=$1',[email]);
  expect((await login(password)).status).toBe(403);
  await db.query("UPDATE users SET verified_at=now(),status='deactivated' WHERE email=$1",[email]);
  expect((await login(password)).status).toBe(403);
});
