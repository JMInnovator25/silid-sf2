import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { connection } from '../src/db/migrate';
import { expect, test } from 'vitest';

test('migration 001 is reversible, repeatable and enforces repository invariants', () => {
  const database = process.env.DATABASE_URL;
  if (!database) throw new Error('Set DATABASE_URL to a PostgreSQL test database.');
  const schema = 'migration_' + randomUUID().replaceAll('-', '');
  const target = connection(database);
  const env = { ...target.env, PGOPTIONS: '-c search_path=' + schema };
  function query(sql: string): string {
    return execFileSync('psql', [...target.args, '-XAtq', '-v', 'ON_ERROR_STOP=1'], {
      input: sql, env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe']
    }).trim();
  }
  function migrate(direction: string) {
    execFileSync(process.execPath, ['dist/db/migrate.js', direction], { env });
  }

  query('CREATE SCHEMA ' + schema);
  try {
    migrate('up');
    migrate('up');
    expect(query('SELECT count(*) FROM categories')).toBe('5');
    expect(query('SELECT count(*) FROM schools')).toBe('2');
    expect(query('SELECT count(*) FROM subjects')).toBe('8');
    expect(query('SELECT count(*) FROM grade_levels')).toBe('13');
    const user = query(`INSERT INTO users (full_name,email,password_hash,role,school_id)
      SELECT 'Test','test@example.invalid','fixture','teacher',id FROM schools LIMIT 1 RETURNING id`);
    const group = query(`INSERT INTO version_groups (owner_id,school_id,normalized_filename)
      SELECT id,school_id,'report.pdf' FROM users RETURNING id`);
    const insertFile = (version: number) => query(`INSERT INTO files
      (version_group_id,version,owner_id,school_id,category_id,subject_id,grade_level_id,
       title,description,original_filename,mime_type,file_size,onedrive_item_id)
      SELECT '${group}',${version},id,school_id,1,1,1,'Report','Description','Report.PDF',
        'application/pdf',123,'fixture-${version}' FROM users RETURNING id`);
    const first = insertFile(1);
    expect(() => insertFile(2)).toThrow(/files_one_current/);
    query('UPDATE files SET is_current = false');
    insertFile(2);
    const save = `INSERT INTO shared_references (file_id,user_id) VALUES ('${first}','${user}')`;
    query(save);
    expect(() => query(save)).toThrow(/duplicate key/);
    expect(() => query(`INSERT INTO sessions (user_id,token_digest) VALUES ('${user}','short')`))
      .toThrow(/check constraint/);
    migrate('down');
    expect(query("SELECT to_regclass('files') IS NULL")).toBe('t');
    migrate('down');
    migrate('up');
    expect(query('SELECT count(*) FROM files')).toBe('0');
    expect(query('SELECT count(*) FROM categories')).toBe('5');
  } finally {
    query('DROP SCHEMA ' + schema + ' CASCADE');
  }
}, 30000);
