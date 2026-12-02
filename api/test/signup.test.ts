import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { HttpRequest, InvocationContext } from '@azure/functions';
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { signupHandler } from '../src/functions/signup';
import { tokenDigest, verifyHandler } from '../src/functions/verify';

const schema = 'signup_' + randomUUID().replaceAll('-', '');
const db = new Pool({ connectionString: process.env.DATABASE_URL, options: '-c search_path=' + schema });
const ctx = new InvocationContext();
const schoolId = '00000000-0000-4000-8000-000000000001';
const form = () => ({ fullName: 'Teacher', email: randomUUID() + '@deped.gov.ph',
  password: 'test-only-passphrase', schoolId, consent: true, policyVersion: 'test-policy' });
function post(body: unknown) {
  return new HttpRequest({ method: 'POST', url: 'https://example.invalid/',
    headers: { 'Content-Type': 'application/json' }, body: { string: JSON.stringify(body) } });
}
beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the test database.');
  vi.stubEnv('POLICY_VERSION', 'test-policy');
  await db.query('CREATE SCHEMA ' + schema);
  await db.query(readFileSync('migrations/001.up.sql', 'utf8'));
  await db.query(readFileSync('migrations/002.up.sql', 'utf8'));
});
afterAll(async () => {
  try { await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); }
  finally { await db.end(); vi.unstubAllEnvs(); }
});

test('signup records an active teacher and consent; concurrent verification succeeds once', async () => {
  const data = form();
  const send = vi.fn(async (_email: string, _token: string) => {});
  const signup = signupHandler(db, send);
  const response = await signup(post({ ...data, email: data.email.toUpperCase() }), ctx);
  expect(response.status).toBe(202);
  expect((await signup(post(data), ctx)).status).toBe(202);
  expect(send).toHaveBeenCalledTimes(1);
  const [address, token] = send.mock.calls[0];
  expect(address).toBe(data.email);
  const user = (await db.query(`SELECT u.*, c.policy_version,c.accepted_at,v.token_digest
    FROM users u JOIN consents c ON c.user_id=u.id JOIN email_verifications v ON v.user_id=u.id
    WHERE email=$1`, [address])).rows[0];
  expect(user).toMatchObject({ role: 'teacher', school_id: schoolId, status: 'active', verified_at: null,
    policy_version: 'test-policy', token_digest: tokenDigest(token) });
  expect(user.accepted_at).toBeInstanceOf(Date);
  expect(user.password_hash).toMatch(/^\$argon2id\$/);
  expect(await argon2.verify(user.password_hash, data.password)).toBe(true);
  expect(JSON.stringify(response)).not.toContain(token);
  const verify = verifyHandler(db);
  const results = await Promise.all([verify(post({ token }), ctx), verify(post({ token }), ctx)]);
  expect(results.map(r => r.status).sort()).toEqual([204, 400]);
  expect((await db.query('SELECT verified_at FROM users WHERE id=$1', [user.id])).rows[0].verified_at).toBeInstanceOf(Date);
  expect((await db.query('SELECT action FROM audit_log WHERE actor_id=$1 ORDER BY id', [user.id])).rows)
    .toEqual([{ action: 'signup' }, { action: 'verify' }]);
});

test.each([{ password: '12345678901' }, { email: 'a@sub.deped.gov.ph' }, { email: 'a@example.invalid' }, { role: 'school_admin' },
  { consent: false }, { policyVersion: 'expired' }, { schoolId: randomUUID() }])('rejects invalid registration %o', async invalid => {
  const send = vi.fn();
  expect((await signupHandler(db, send)(post({ ...form(), ...invalid }), ctx)).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});

test('SMTP failure rolls back and expired verification can be retried', async () => {
  const data = form();
  const send = vi.fn(async (_email: string, _token: string) => {});
  send.mockRejectedValueOnce(new Error('mail unavailable'));
  const signup = signupHandler(db, send);
  expect((await signup(post(data), ctx)).status).toBe(503);
  expect((await db.query('SELECT id FROM users WHERE email=$1', [data.email])).rowCount).toBe(0);
  expect((await signup(post(data), ctx)).status).toBe(202);
  const expired = send.mock.calls[1][1];
  await db.query("UPDATE email_verifications SET expires_at=now() WHERE token_digest=$1", [tokenDigest(expired)]);
  expect((await verifyHandler(db)(post({ token: expired }), ctx)).status).toBe(400);
  expect((await signup(post(data), ctx)).status).toBe(202);
  expect((await verifyHandler(db)(post({ token: send.mock.calls[2][1] }), ctx)).status).toBe(204);
});
