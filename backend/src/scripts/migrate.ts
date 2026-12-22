import { applyMigrations } from './applyMigrations';
import { Client } from 'pg';
import dotenv from 'dotenv';
import { getPostgresOptions } from '../config/postgresOptions';

dotenv.config();

async function run(): Promise<void> {
  const connection = new Client(getPostgresOptions());
  await connection.connect();

  try {
    const applied = await applyMigrations(connection);
    for (const name of applied) console.log(`Migration ${name} aplicada com sucesso.`);
  } finally {
    await connection.end();
  }
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Erro desconhecido';
  console.error(`Falha ao aplicar migrations: ${message}`);
  process.exitCode = 1;
});
