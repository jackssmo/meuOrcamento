import db from '../config/db';

export async function readTools(user: number) {
  const { rows } = await db.query(
    `SELECT
      COALESCE((SELECT json_agg(r ORDER BY length(pattern) DESC,id DESC) FROM category_rules r WHERE user_id=$1),'[]') AS rules,
      COALESCE((SELECT json_agg(f ORDER BY name) FROM saved_filters f WHERE user_id=$1),'[]') AS filters,
      COALESCE((SELECT json_agg(b ORDER BY created_at DESC) FROM import_batches b WHERE user_id=$1),'[]') AS batches,
      COALESCE((SELECT json_agg(notice) FROM notification_reads WHERE user_id=$1),'[]') AS seen`,[user]);
  return rows[0];
}

export const tables = ['accounts','account_transfers','cards','categories','recurrences','budgets','goals',
  'import_batches','transactions','category_rules','saved_filters','notification_reads','personal_items'];
export async function financialBackup(user: number, client: Pick<typeof db,'query'> = db) {
  const parts = tables.map(table =>
    `'${table}',COALESCE((SELECT json_agg(t) FROM ${table} t WHERE user_id=$1),'[]')`);
  const { rows } = await client.query(
    `SELECT json_build_object('version',2,'owner',$1::bigint,'exported_at',CURRENT_TIMESTAMP,
      'cycle_day',(SELECT cycle_day FROM users WHERE id=$1),
      ${parts.join(',')},
      'goal_movements', COALESCE((SELECT json_agg(m) FROM goal_movements m
        JOIN goals g ON g.id=m.goal_id WHERE g.user_id=$1),'[]'))::text AS backup`, [user]);
  return rows[0]!.backup as string;
}
