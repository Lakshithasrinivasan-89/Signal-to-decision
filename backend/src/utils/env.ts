import dotenv from 'dotenv';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';

function requireEnv(name: string, testFallback?: string): string {
  const val = process.env[name];
  if (val && val.trim().length > 0) return val.trim();
  if (isTest && testFallback) return testFallback;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return testFallback ?? '';
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  databaseUrl: requireEnv('DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/signal_to_decision?schema=public'),
  jwtSecret: requireEnv('JWT_SECRET', 'test-only-jwt-secret-key-at-least-32-chars'),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  aiServiceTimeoutMs: Number(process.env.AI_SERVICE_TIMEOUT_MS || 30000),
  cookieName: 'std_token',
};
