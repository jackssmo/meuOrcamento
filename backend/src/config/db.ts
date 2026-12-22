import { Pool, types } from 'pg';
import dotenv from 'dotenv';
import { getPostgresOptions } from './postgresOptions';

dotenv.config();

// A PostgreSQL DATE is a calendar day, not a timestamp in the server's timezone.
types.setTypeParser(types.builtins.DATE, value => value);

const pool = new Pool({
  ...getPostgresOptions(),
  max: 10,
  idleTimeoutMillis: 60000,
});

pool.query('SELECT 1').then(() => {
  console.log('Conexão com o PostgreSQL estabelecida com sucesso!');
}).catch((error: unknown) => {
  console.error('Erro ao conectar ao PostgreSQL:', error);
});

export default pool;