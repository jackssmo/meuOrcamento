import fs from 'node:fs/promises';
import path from 'node:path';

type Connection = {
  query(sql: string, params?: string[]): Promise<{ rows: unknown[] }>;
};

export async function applyMigrations(connection: Connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  const migrationsPath = path.resolve(process.cwd(), 'migrations');
  const files = (await fs.readdir(migrationsPath)).filter(file => file.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const name of files) {
    const existing = await connection.query('SELECT name FROM schema_migrations WHERE name = $1', [name]);
    if (existing.rows.length) continue;
    const sql = await fs.readFile(path.join(migrationsPath, name), 'utf8');
    await connection.query('BEGIN');
    try {
      // Fresh databases already have password_hash. A failed ALTER aborts the entire transaction.
      const alreadyRenamed = name === '003_rename_password_column.sql' && (await connection.query(
        "SELECT 1 FROM pg_attribute WHERE attrelid = 'users'::regclass AND attname = 'password_hash' AND NOT attisdropped",
      )).rows.length > 0;
      if (!alreadyRenamed) {
        for (const statement of sql.split(';').map(part => part.trim()).filter(Boolean)) {
          await connection.query(statement);
        }
      }
      await connection.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
      await connection.query('COMMIT');
      applied.push(name);
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    }
  }
  return applied;
}
