import { Pool } from 'pg';
import { z } from 'zod';
import { resolveSession } from '../lib/access';
import { transaction } from '../functions/verify';

const commandName = z.enum(['create-district-admin','create-school-admin','deactivate-user','reassign-teacher','list-users']);

export async function administer(db: Pool, argv: string[], token?: string) {
  const command = commandName.parse(argv[0]);
  const expected = command === 'list-users' ? 1 : command === 'reassign-teacher' ? 3 : 2;
  if (argv.length !== expected) throw new Error('Invalid command arguments.');
  const targetId = argv[1] && z.uuid().parse(argv[1]);
  const schoolId = argv[2] && z.uuid().parse(argv[2]);
  const actor = token ? await resolveSession(db, 'Bearer ' + token) : null;
  const bootstrap = !token && command === 'create-district-admin';
  if (!bootstrap && (!actor || actor.role === 'teacher')) throw new Error('Administrator session required.');

  return transaction(db, async client => {
    if (bootstrap) {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('silid:first-admin'))");
      if ((await client.query("SELECT 1 FROM users WHERE role='district_admin'")).rowCount)
        throw new Error('Bootstrap is closed.');
    }
    if (actor) {
      const authorized = await client.query(`SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id
        WHERE u.id=$1 AND s.id=$2 AND s.revoked_at IS NULL AND u.status='active'
        AND u.verified_at IS NOT NULL AND u.role=$3 AND u.school_id IS NOT DISTINCT FROM $4
        AND s.last_seen_at>now()-interval '8 hours' AND s.created_at>now()-interval '7 days' FOR SHARE OF u,s`,
        [actor.userId, actor.sessionId, actor.role, actor.schoolId]);
      if (!authorized.rowCount) throw new Error('Administrator session required.');
    }
    const district = bootstrap || actor?.role === 'district_admin';
    if (command === 'list-users') {
      return (await client.query(`SELECT id,full_name AS name,role,status,school_id FROM users
        WHERE $1 OR school_id=$2 ORDER BY full_name,id`, [district,actor?.schoolId])).rows;
    }
    const result = await client.query('SELECT role,school_id,status,verified_at FROM users WHERE id=$1 FOR UPDATE',[targetId]);
    const target = result.rows[0];
    if (!target || (!district && (target.school_id !== actor?.schoolId || target.role !== 'teacher')))
      throw new Error('User unavailable.');
    if (targetId === actor?.userId) throw new Error('Cannot change your own account.');
    switch (command) {
      case 'create-district-admin':
      case 'create-school-admin': {
        if (!district || !target.verified_at || target.status !== 'active' || target.role !== 'teacher')
          throw new Error('A verified active teacher and district authority are required.');
        const role = command === 'create-district-admin' ? 'district_admin' : 'school_admin';
        await client.query("UPDATE users SET role=$2,school_id=CASE WHEN $2='district_admin' THEN NULL ELSE school_id END WHERE id=$1",
          [targetId,role]);
        break;
      }
      case 'deactivate-user':
        if (target.role === 'district_admin') throw new Error('District administrators cannot be deactivated by this command.');
        await client.query("UPDATE users SET status='deactivated' WHERE id=$1",[targetId]);
        break;
      case 'reassign-teacher':
        if (target.role !== 'teacher') throw new Error('Choose a teacher.');
        if (!(await client.query('SELECT id FROM schools WHERE id=$1',[schoolId])).rowCount) throw new Error('Unknown school.');
        await client.query('UPDATE users SET school_id=$2 WHERE id=$1',[targetId,schoolId]);
        break;
    }
    await client.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[targetId]);
    await client.query(`INSERT INTO audit_log(actor_id,action,target_type,target_id,meta)
      VALUES ($1,'role-change','user',$2,$3)`, [actor?.userId ?? null,targetId,
      JSON.stringify({ command, bootstrap, previousRole: target.role, previousSchool: target.school_id, destinationSchool: schoolId })]);
    return { id: targetId, command };
  });
}

if (require.main === module) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required.');
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  administer(db,process.argv.slice(2),process.env.SILID_ADMIN_TOKEN)
    .then(result => console.log(JSON.stringify(result)))
    .catch(() => { console.error('Command failed. Check arguments, authorization and database configuration.'); process.exitCode=1; })
    .finally(() => db.end());
}
