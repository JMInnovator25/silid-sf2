import { taxonomyHandler } from './taxonomy';
import { loginHandler, logoutHandler, meHandler } from './sessions';
import { randomBytes } from 'node:crypto';
import { app } from '@azure/functions';
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { withCors } from '../lib/http';
import { failure, payload, tokenDigest, transaction, verifyHandler } from './verify';

const registration = z.strictObject({
  fullName: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(8).max(256),
  schoolId: z.uuid(),
  consent: z.literal(true),
  policyVersion: z.string().min(1).max(100)
});

type SendVerification = (email: string, token: string) => Promise<void>;

async function sendVerification(email: string, token: string): Promise<void> {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !MAIL_FROM) throw new Error('Mail configuration is incomplete.');
  const mail = nodemailer.createTransport({
    host: SMTP_HOST, port: 587, requireTLS: true,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
  });
  await mail.sendMail({
    from: MAIL_FROM, to: email, subject: 'Verify your Silid teacher account',
    text: 'If you signed up for Silid, open the following link within 24 hours to confirm your email address. ' +
      'If you did not sign up, ignore this message.\n\nhttps://jminnovator25.github.io/silid-sf2/#verify=' + token
  });
}

export function signupHandler(db: Pool, send: SendVerification = sendVerification) {
  return withCors('POST', async req => {
    const body = registration.safeParse(await payload(req));
    if (!body.success) return failure(400, 'invalid_signup', 'Check the signup fields and accept the privacy policy.');
    const { fullName, email, password, schoolId, policyVersion } = body.data;
    const domain = (process.env.ALLOWED_EMAIL_DOMAINS ?? 'deped.gov.ph').trim().toLowerCase();
    if (email.split('@')[1] !== domain) return failure(400, 'invalid_domain', 'Use your DepEd email address.');
    if (!process.env.POLICY_VERSION) return failure(503, 'signup_unavailable', 'Signup is temporarily unavailable.');
    if (policyVersion !== process.env.POLICY_VERSION) return failure(400, 'policy_changed', 'Accept the current privacy policy.');
    const accepted = { status: 202, jsonBody: { message: 'Check your email for verification instructions.' } };
    try {
      const hash = await argon2.hash(password, { type: argon2.argon2id });
      return await transaction(db, async client => {
        const school = await client.query('SELECT id FROM schools WHERE id=$1 FOR KEY SHARE', [schoolId]);
        if (!school.rowCount) return failure(400, 'invalid_school', 'Choose a listed school.');
        const inserted = await client.query(`
          INSERT INTO users(full_name,email,password_hash,role,school_id)
          VALUES ($1,$2,$3,'teacher',$4) ON CONFLICT (email) DO NOTHING RETURNING id`,
          [fullName, email, hash, schoolId]);
        let id = inserted.rows[0]?.id;
        if (id) {
          await client.query('INSERT INTO consents(user_id,policy_version) VALUES ($1,$2)', [id, policyVersion]);
          await client.query("INSERT INTO audit_log(actor_id,action,target_type,target_id) VALUES ($1,'signup','user',$2)", [id, id]);
        } else {
          const pending = await client.query(`
            SELECT id,password_hash FROM users WHERE email=$1 AND verified_at IS NULL
              AND status='active' AND role='teacher' FOR UPDATE`, [email]);
          const user = pending.rows[0];
          if (!user || !(await argon2.verify(user.password_hash, password))) return accepted;
          id = user.id;
          const valid = await client.query(`
            SELECT 1 FROM email_verifications WHERE user_id=$1 AND used_at IS NULL AND expires_at > now()`, [id]);
          if (valid.rowCount) return accepted;
        }
        const token = randomBytes(32).toString('base64url');
        await client.query(`
          INSERT INTO email_verifications(user_id,token_digest,expires_at)
          VALUES ($1,$2,now()+interval '24 hours')`, [id, tokenDigest(token)]);
        await send(email, token);
        return accepted;
      });
    } catch {
      return failure(503, 'signup_unavailable', 'Signup is temporarily unavailable. Please try again.');
    }
  });
}

const db = new Pool({ connectionString: process.env.DATABASE_URL });
app.http('signup', { route: 'auth/signup', methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', handler: signupHandler(db) });
app.http('verify', { route: 'auth/verify', methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', handler: verifyHandler(db) });
app.http('login', { route: 'auth/login', methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', handler: loginHandler(db) });
app.http('logout', { route: 'auth/logout', methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', handler: logoutHandler(db) });
app.http('me', { route: 'me', methods: ['GET', 'OPTIONS'], authLevel: 'anonymous', handler: meHandler(db) });
app.http('taxonomy', { route: 'taxonomy', methods: ['GET', 'OPTIONS'], authLevel: 'anonymous', handler: taxonomyHandler(db) });
