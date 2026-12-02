import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { z } from 'zod';

export type Role = 'teacher' | 'school_admin' | 'district_admin';
export interface Principal {
  sessionId: string;
  userId: string;
  schoolId: string | null;
  role: Role;
}

// Task 06 issues base64url-encoded random bytes (at least 32 bytes).
const authorization = z.string().regex(/^Bearer [A-Za-z0-9_-]{43,512}$/i);

export async function resolveSession(db: Pool, header: string | null): Promise<Principal | null> {
  if (!authorization.safeParse(header).success || header === null) return null;
  const digest = createHash('sha256').update(header.slice(7)).digest();
  const result = await db.query<Principal>(`
    UPDATE sessions AS s
       SET last_seen_at = greatest(s.last_seen_at, statement_timestamp())
      FROM users AS u
     WHERE s.token_digest = $1 AND s.user_id = u.id
       AND s.revoked_at IS NULL AND u.status = 'active' AND u.verified_at IS NOT NULL
       AND s.last_seen_at > statement_timestamp() - interval '8 hours'
       AND s.created_at > statement_timestamp() - interval '7 days'
    RETURNING s.id AS "sessionId", u.id AS "userId", u.school_id AS "schoolId", u.role
  `, [digest]);
  return result.rows[0] ?? null;
}

export function canReadSchool(user: Principal, schoolId: string): boolean {
  return user.role === 'district_admin' || user.schoolId === schoolId;
}
