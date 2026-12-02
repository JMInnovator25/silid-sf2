import type { Pool } from 'pg';
import { withCors, withSession } from '../lib/http';

export function taxonomyHandler(db: Pool) {
  return withSession(db, 'GET', ['teacher', 'school_admin', 'district_admin'], async () => {
    const result = await db.query(`
      SELECT
        (SELECT json_agg(json_build_object('id', id, 'name', name) ORDER BY sort_order) FROM categories) AS categories,
        (SELECT json_agg(json_build_object('id', id, 'name', name) ORDER BY sort_order) FROM subjects) AS subjects,
        (SELECT json_agg(json_build_object('id', id, 'name', name) ORDER BY sort_order) FROM grade_levels) AS grades,
        (SELECT json_agg(json_build_object('id', id, 'name', name) ORDER BY name, id) FROM schools) AS schools
    `);
    const { categories, subjects, grades, schools } = result.rows[0];
    return { status: 200, headers: { 'Cache-Control': 'private, no-store' },
      jsonBody: { categories: categories ?? [], subjects: subjects ?? [], grades: grades ?? [], schools: schools ?? [] } };
  });
}
export function schoolsHandler(db: Pool) {
  return withCors('GET', async () => ({
    status: 200, jsonBody: { schools: (await db.query('SELECT id,name FROM schools ORDER BY name,id')).rows }
  }));
}
