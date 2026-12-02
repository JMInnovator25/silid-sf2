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

  const sql = readFileSync(resolve(__dirname, '../../migrations/001.' + direction + '.sql'), 'utf8');
  const applied = direction === 'up';
  // Keep the version check, DDL, seeds and ledger update in one locked transaction.
  const script = [
    'BEGIN;',
    "SELECT pg_advisory_xact_lock(hashtext('silid:migrations'));",
    'CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY);',
    'SELECT EXISTS (SELECT FROM schema_migrations WHERE version = 1) AS applied \\gset',
    applied ? '\\if :applied\n\\else' : '\\if :applied',
    sql,
    applied ? 'INSERT INTO schema_migrations VALUES (1);' : 'DELETE FROM schema_migrations WHERE version = 1;',
    '\\endif', 'COMMIT;'
  ].join('\n');
  const target = connection(process.env.DATABASE_URL);
  const result = spawnSync('psql', [...target.args, '-X', '-q', '-v', 'ON_ERROR_STOP=1'], {
    input: script, stdio: ['pipe', 'inherit', 'inherit'],
    env: target.env
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
if (require.main === module) migrate(process.argv[2]);
