import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function connection(database: string) {
  const target = new URL(database);
  const password = decodeURIComponent(target.password) || target.searchParams.get('password');
  target.password = '';
  target.searchParams.delete('password');
  return {
    args: ['--dbname', target.toString()],
    env: password ? { ...process.env, PGPASSWORD: password } : process.env
  };
}

function migrate(direction: string | undefined): void {
  if (direction !== 'up' && direction !== 'down') throw new Error('Choose up or down.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');

  const applied = direction === 'up';
  const steps = (applied ? [1,2] : [2,1]).flatMap(version => {
    const file = String(version).padStart(3, '0') + '.' + direction + '.sql';
    return [
      `SELECT EXISTS (SELECT FROM schema_migrations WHERE version = ${version}) AS applied \\gset`,
      applied ? '\\if :applied\n\\else' : '\\if :applied',
      readFileSync(resolve(__dirname, '../../migrations', file), 'utf8'),
      applied ? `INSERT INTO schema_migrations VALUES (${version});` : `DELETE FROM schema_migrations WHERE version=${version};`,
      '\\endif'
    ];
  });
  const script = ['BEGIN;', "SELECT pg_advisory_xact_lock(hashtext('silid:migrations'));",
    'CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY);', ...steps, 'COMMIT;'].join('\n');
  const target = connection(process.env.DATABASE_URL);
  const result = spawnSync('psql', [...target.args, '-X', '-q', '-v', 'ON_ERROR_STOP=1'], {
    input: script, stdio: ['pipe', 'inherit', 'inherit'],
    env: target.env
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
if (require.main === module) migrate(process.argv[2]);
