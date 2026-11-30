import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PoolConfig } from 'pg';

function getSslConfig(caPath?: string): PoolConfig['ssl'] {
  if (!caPath) {
    throw new Error('DB_SSL_CA deve apontar para o certificado CA quando SSL estiver habilitado.');
  }

  return {
    rejectUnauthorized: true,
    ca: readFileSync(path.resolve(caPath), 'utf8'),
  };
}

export function getPostgresOptions(): PoolConfig {
  const caPath = process.env.DB_SSL_CA;
  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl) {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get('sslmode');
    parsed.searchParams.delete('sslmode');

    const sslEnabled = Boolean(caPath)
      || process.env.DB_SSL === 'true'
      || (sslMode !== null && sslMode !== 'disable');

    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 5432,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
      ...(sslEnabled ? { ssl: getSslConfig(caPath) } : {}),
    };
  }

  const required = (name: string): string => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} não configurado.`);
    return value;
  };

  const sslEnabled = Boolean(caPath) || process.env.DB_SSL === 'true';

  return {
    host: required('DB_HOST'),
    user: required('DB_USER'),
    password: required('DB_PASSWORD'),
    database: required('DB_NAME'),
    port: Number(process.env.DB_PORT || 5432),
    ...(sslEnabled ? { ssl: getSslConfig(caPath) } : {}),
  };
}
