import { describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import type { Response } from 'express';
import { authMiddleware, type AuthRequest } from './auth.middleware';

vi.mock('../config/env', () => ({
  env: { jwtSecret: 'test-secret' },
}));

describe('authMiddleware', () => {
  it('accepts a safe numeric user ID encoded as a PostgreSQL BIGINT string', () => {
    const token = jwt.sign({ id: '42' }, 'test-secret');
    const req = {
      headers: { authorization: `Bearer ${token}` },
    } as AuthRequest;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    const next = vi.fn();

    authMiddleware(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(req.user).toEqual({ id: 42 });
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects user IDs that cannot be represented safely as numbers', () => {
    const token = jwt.sign({ id: '9007199254740992' }, 'test-secret');
    const req = {
      headers: { authorization: `Bearer ${token}` },
    } as AuthRequest;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    const next = vi.fn();

    authMiddleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });
});
