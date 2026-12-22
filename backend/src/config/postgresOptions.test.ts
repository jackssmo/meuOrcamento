import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPostgresOptions } from './postgresOptions';

describe('getPostgresOptions', () => {
  let caDirectory: string;
  let caPath: string;

  beforeEach(() => {
    caDirectory = mkdtempSync(path.join(tmpdir(), 'postgres-options-'));
    caPath = path.join(caDirectory, 'ca.pem');
    writeFileSync(caPath, 'test CA certificate');
    vi.stubEnv('DATABASE_URL', 'postgres://user:pass@db.example:23249/defaultdb?sslmode=require');
    vi.stubEnv('DB_SSL_CA', caPath);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(caDirectory, { recursive: true, force: true });
  });

  it('uses the URL connection details and validates TLS with the configured CA', () => {
    const options = getPostgresOptions();

    expect(options).toMatchObject({
      host: 'db.example',
      port: 23249,
      user: 'user',
      password: 'pass',
      database: 'defaultdb',
      ssl: {
        rejectUnauthorized: true,
        ca: 'test CA certificate',
      },
    });
  });

  it('uses Node trust roots when the URL enables SSL without a custom CA', () => {
    vi.stubEnv('DB_SSL_CA', undefined);
    vi.stubEnv('DB_SSL', 'false');

    expect(getPostgresOptions().ssl).toEqual({ rejectUnauthorized: true });
  });

  it('reports an explicitly configured missing CA', () => {
    vi.stubEnv('DB_SSL_CA', path.join(caDirectory, 'missing.pem'));
    expect(() => getPostgresOptions()).toThrow(/ENOENT/);
  });

  it('keeps local connections and encoded credentials working without TLS', () => {
    vi.stubEnv('DATABASE_URL', 'postgres://user:p%40ss@localhost:5433/db?sslmode=disable&application_name=budget');
    vi.stubEnv('DB_SSL_CA', '');
    vi.stubEnv('DB_SSL', 'false');
    expect(getPostgresOptions()).toMatchObject({
      password: 'p@ss', port: 5433, ssl: false, application_name: 'budget',
    });
  });

  it('validates TLS using Node trust roots when DB_SSL is true', () => {
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('DB_SSL_CA', '');
    vi.stubEnv('DB_SSL', 'true');
    for (const key of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) vi.stubEnv(key, 'test');
    expect(getPostgresOptions().ssl).toEqual({ rejectUnauthorized: true });
  });
});
