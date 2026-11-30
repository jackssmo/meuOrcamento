import type { QueryResultRow } from 'pg';
import pool from '../config/db';
import { User } from '../models/User';
import { IUserRepository } from './IUserRepository';

export class UserRepository implements IUserRepository {
  
  async findByEmail(email: string): Promise<User | null> {
    const { rows } = await pool.query<QueryResultRow>(
      'SELECT id, name, email, password_hash, created_at FROM users WHERE email = $1',
      [email]
    );
    if (rows.length === 0) return null;
    return rows[0] as User;
  }

  async findById(id: number): Promise<User | null> {
    const { rows } = await pool.query<QueryResultRow>(
      'SELECT id, name, email, password_hash, created_at FROM users WHERE id = $1',
      [id]
    );
    return rows.length === 0 ? null : rows[0] as User;
  }

  async save(user: User): Promise<User> {
    const { rows } = await pool.query<{ id: number }>(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id',
      [user.name ?? null, user.email, user.password_hash]
    );
    const row = rows[0];
    if (!row) throw new Error('O banco não retornou o ID do usuário criado.');
    return { ...user, id: row.id };
  }

  async update(id: number, data: { name: string; email: string; password_hash: string }): Promise<void> {
    await pool.query(
      'UPDATE users SET name = $1, email = $2, password_hash = $3 WHERE id = $4',
      [data.name, data.email, data.password_hash, id],
    );
  }
}