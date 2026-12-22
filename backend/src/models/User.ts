export interface User {
  id?: number; // Opcional com '?' porque o banco gera automaticamente
  name?: string;
  email: string;
  cycle_day?: number;
  password_hash: string;
  created_at?: Date;
}
