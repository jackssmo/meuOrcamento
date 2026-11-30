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

  it('requires a CA certificate when the URL enables SSL', () => {
    vi.stubEnv('DB_SSL_CA', '');

    expect(() => getPostgresOptions()).toThrow('DB_SSL_CA deve apontar para o certificado CA');
  });
});
