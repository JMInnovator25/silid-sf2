import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { HttpRequest, InvocationContext } from '@azure/functions';
import { beforeAll, afterAll, expect, test } from 'vitest';
import { administer } from '../src/cli/admin';
import { signupHandler } from '../src/functions/signup';
import { verifyHandler } from '../src/functions/verify';
import { loginHandler } from '../src/functions/sessions';
import { schoolsHandler } from '../src/functions/taxonomy';

const schema = 'hardening_' + randomUUID().replaceAll('-','');
const db = new Pool({ connectionString: process.env.DATABASE_URL, options: '-c search_path=' + schema });
const ctx = new InvocationContext();
beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('Test database required.');
  await db.query('CREATE SCHEMA ' + schema);
  for (const v of ['001','002']) await db.query(readFileSync('migrations/'+v+'.up.sql','utf8'));
});
afterAll(async () => { try { await db.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE'); } finally { await db.end(); } });
function request(ip: string, email: string) {
  return new HttpRequest({ method:'POST',url:'https://example.invalid',headers:{'x-forwarded-for':ip}, body:{string:JSON.stringify({email})} });
}
test.each(['signup','login','verify'])('%s allows exactly ten concurrent attempts', async route => {
  const handlers = { signup: signupHandler(db), login: loginHandler(db), verify: verifyHandler(db) };
  const handler = handlers[route as keyof typeof handlers];
  const calls = await Promise.all(Array.from({length:11},(_,i)=>handler(request('192.0.2.3',i%2?'TEST@example.invalid':'test@example.invalid'),ctx)));
  expect(calls.filter(r=>r.status===400)).toHaveLength(10);
  const blocked = calls.find(r=>r.status===429);
  expect(Number(new Headers(blocked?.headers).get('Retry-After'))).toBeGreaterThan(0);
  expect((await handler(request('192.0.2.4','test@example.invalid'),ctx)).status).toBe(400);
  await db.query("UPDATE auth_rate_limits SET expires_at=now()-interval '1 second'");
  expect((await handler(request('192.0.2.3','test@example.invalid'),ctx)).status).toBe(400);
});
test('public school listing contains only identifiers and names',async()=>{
  const response=await schoolsHandler(db)(new HttpRequest({method:'GET',url:'https://example.invalid'}),ctx);
  expect(response.status).toBe(200);
  expect(response.jsonBody.schools).toHaveLength(2);
  expect(Object.keys(response.jsonBody.schools[0]).sort()).toEqual(['id','name']);
});
test('CLI bootstraps once, enforces school scope, revokes sessions and audits changes',async()=>{
  const schools=(await db.query('SELECT id FROM schools ORDER BY name')).rows;
  async function user(school: number) {
    const r=await db.query("INSERT INTO users(full_name,email,password_hash,role,school_id,verified_at) VALUES ('Teacher',$1,'fixture','teacher',$2,now()) RETURNING id",[randomUUID()+'@example.invalid',schools[school].id]);
    return r.rows[0].id;
  }
  async function session(id:string) {
    const token=randomBytes(32).toString('base64url');
    await db.query('INSERT INTO sessions(user_id,token_digest) VALUES ($1,$2)',[id,createHash('sha256').update(token).digest()]);
    return token;
  }
  const district=await user(0), admin=await user(0), teacher=await user(0), other=await user(1);
  await administer(db,['create-district-admin',district]);
  await expect(administer(db,['create-district-admin',admin])).rejects.toThrow();
  const dt=await session(district);
  await administer(db,['create-school-admin',admin],dt);
  const st=await session(admin);
  expect(await administer(db,['list-users'],st)).toHaveLength(2);
  await expect(administer(db,['deactivate-user',other],st)).rejects.toThrow();
  await session(teacher);
  await administer(db,['reassign-teacher',teacher,schools[1].id],st);
  await expect(administer(db,['deactivate-user',teacher],st)).rejects.toThrow();
  await administer(db,['deactivate-user',teacher],dt);
  expect((await db.query('SELECT revoked_at FROM sessions WHERE user_id=$1',[teacher])).rows[0].revoked_at).toBeInstanceOf(Date);
  expect((await db.query("SELECT count(*)::int AS n FROM audit_log WHERE action='role-change'")).rows[0].n).toBe(4);
});
