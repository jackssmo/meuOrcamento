import type { QueryResultRow } from 'pg';
import pool from '../config/db';
import { User } from '../models/User';
import { IUserRepository } from './IUserRepository';

function normalizeUserId(value: unknown): number {
  const id = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : Number.NaN;

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('O banco retornou um ID de usuário inválido.');
  }
  return id;
}

function mapUser(row: QueryResultRow): User {
  return { ...row, id: normalizeUserId(row.id) } as User;
}

export class UserRepository implements IUserRepository {
  
  async findByEmail(email: string): Promise<User | null> {
    const { rows } = await pool.query<QueryResultRow>(
      'SELECT id, name, email, password_hash, created_at, cycle_day FROM users WHERE email = $1',
      [email]
    );
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  async findById(id: number): Promise<User | null> {
    const { rows } = await pool.query<QueryResultRow>(
      'SELECT id, name, email, password_hash, created_at, cycle_day FROM users WHERE id = $1',
      [id]
    );
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  async updateCycleDay(id: number, day: number) {
    const { rows } = await pool.query(
      'UPDATE users SET cycle_day = $2 WHERE id = $1 RETURNING id, name, email, created_at, cycle_day',
      [id, day],
    );
    return rows[0] ? { ...rows[0], id: normalizeUserId(rows[0].id) } : null;
  }

  async save(user: User): Promise<User> {
    const { rows } = await pool.query<QueryResultRow>(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id',
      [user.name ?? null, user.email, user.password_hash]
    );
    const row = rows[0];
    if (!row) throw new Error('O banco não retornou o ID do usuário criado.');
    return { ...user, id: normalizeUserId(row.id) };
  }

  async update(id: number, data: { name: string; email: string; password_hash: string }): Promise<void> {
    await pool.query(
      'UPDATE users SET name = $1, email = $2, password_hash = $3 WHERE id = $4',
      [data.name, data.email, data.password_hash, id],
    );
  }
}
