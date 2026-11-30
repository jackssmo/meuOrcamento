import fs from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import dotenv from 'dotenv';
import { getPostgresOptions } from '../config/postgresOptions';

dotenv.config();

async function run(): Promise<void> {
  const connection = new Client(getPostgresOptions());
  await connection.connect();

  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const migrationsPath = path.resolve(process.cwd(), 'migrations');
    const migrationFiles = (await fs.readdir(migrationsPath))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const migrationName of migrationFiles) {
      const { rows } = await connection.query<{ name: string }>(
        'SELECT name FROM schema_migrations WHERE name = $1',
        [migrationName],
      );
      if (rows.length > 0) continue;

      const migration = await fs.readFile(path.join(migrationsPath, migrationName), 'utf8');
      const statements = migration.split(';').map((statement) => statement.trim()).filter(Boolean);
      await connection.query('BEGIN');
      try {
        for (const statement of statements) {
          try {
            await connection.query(statement);
          } catch (error: unknown) {
            const code = (error as { code?: string }).code;
            const isLegacyPasswordRename =
              migrationName === '003_rename_password_column.sql' &&
              statement.startsWith('ALTER TABLE users') &&
              code === '42703';
            if (!isLegacyPasswordRename) {
              throw error;
            }
          }
        }
        await connection.query(
          'INSERT INTO schema_migrations (name) VALUES ($1)',
          [migrationName],
        );
        await connection.query('COMMIT');
      } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
      }
      console.log(`Migration ${migrationName} aplicada com sucesso.`);
    }
  } finally {
    await connection.end();
  }
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Erro desconhecido';
  console.error(`Falha ao aplicar migrations: ${message}`);
  process.exitCode = 1;
});
