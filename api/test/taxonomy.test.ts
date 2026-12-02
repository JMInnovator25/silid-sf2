import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { HttpRequest, InvocationContext } from '@azure/functions';
import { beforeAll, afterAll, expect, test } from 'vitest';
import { taxonomyHandler } from '../src/functions/taxonomy';

const schema = 'taxonomy_' + randomUUID().replaceAll('-', '');
const db = new Pool({ connectionString: process.env.DATABASE_URL, options: '-c search_path=' + schema });
beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the test database.');
  await db.query('CREATE SCHEMA ' + schema);
  await db.query(readFileSync('migrations/001.up.sql', 'utf8'));
});
afterAll(async () => {
  try { await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); } finally { await db.end(); }
});
function get(token?: string) {
  return taxonomyHandler(db)(new HttpRequest({ method: 'GET', url: 'https://example.invalid/api/taxonomy',
    headers: token ? { Authorization: 'Bearer ' + token } : {} }), new InvocationContext());
}

test('anonymous requests require a session', async () => {
  expect((await get()).status).toBe(401);
});
test.each(['teacher','school_admin','district_admin'])('%s receives ordered taxonomy from PostgreSQL', async role => {
  const token = randomBytes(32).toString('base64url');
  await db.query(`WITH u AS (INSERT INTO users(full_name,email,password_hash,role,school_id,verified_at)
    SELECT 'Fixture',$1,'fixture',$2,id,now() FROM schools LIMIT 1 RETURNING id)
    INSERT INTO sessions(user_id,token_digest) SELECT id,$3 FROM u`,
    [randomUUID()+'@example.invalid',role,createHash('sha256').update(token).digest()]);
  const result = await get(token);
  expect(result.status).toBe(200);
  expect(result.jsonBody.categories.map((x: { id: number }) => x.id)).toEqual([1,2,3,4,5]);
  expect(result.jsonBody.subjects).toHaveLength(8);
  expect(result.jsonBody.grades[12]).toEqual({ id: 12, name: 'Grade 12' });
  expect(result.jsonBody.schools).toHaveLength(2);
});
