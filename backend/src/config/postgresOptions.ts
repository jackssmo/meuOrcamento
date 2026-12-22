import { parseIntoClientConfig } from 'pg-connection-string';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PoolConfig } from 'pg';

function getSslConfig(caPath?: string): PoolConfig['ssl'] {
  if (!caPath) {
    return { rejectUnauthorized: true };
  }
  return {
    rejectUnauthorized: true,
    ca: readFileSync(path.resolve(caPath), 'utf8'),
  };
}

export function getPostgresOptions(): PoolConfig {
  const caPath = process.env.DB_SSL_CA?.trim();
  const databaseUrl = process.env.DATABASE_URL;

  const poolLimits: Pick<PoolConfig, 'max' | 'idleTimeoutMillis' | 'connectionTimeoutMillis'> = {
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  };

  if (databaseUrl) {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get('sslmode');

    const ssl = parsed.searchParams.get('ssl');
    const sslEnabled = Boolean(caPath)
      || process.env.DB_SSL === 'true'
      || (sslMode !== null && sslMode !== 'disable')
      || (ssl !== null && ssl !== 'false' && ssl !== '0');

    // Parse once so pg cannot replace the validated TLS options with URL defaults.
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('ssl');
    return {
      ...parseIntoClientConfig(parsed.toString()),
      ...poolLimits,
      ssl: sslEnabled ? getSslConfig(caPath) : false,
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
    ...poolLimits,
    ...(sslEnabled ? { ssl: getSslConfig(caPath) } : {}),
  };
}