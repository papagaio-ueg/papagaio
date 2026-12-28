const path = require('path');
const dotenv = require('dotenv');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const env = {
  ROOT_DIR,
  PORT: Number(process.env.PORT) || 3000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATA_PROVIDER: (process.env.DATA_PROVIDER || 'public').toLowerCase(),
  INGEST_INTERVAL_SECONDS: Number(process.env.INGEST_INTERVAL_SECONDS ?? 300),
  SQLITE_PATH: path.resolve(ROOT_DIR, process.env.SQLITE_PATH || './data/papagaio.db'),
  GAIO_API_URL: process.env.GAIO_API_URL || 'https://api.gaio.ueg.br/v1',
  GAIO_BRIDGE_URL: process.env.GAIO_BRIDGE_URL || 'https://gestorgaio.com.br/api/sso/bridge/papagaio',
  GAIO_USERS_API_URL: process.env.GAIO_USERS_API_URL || process.env.GAIO_BRIDGE_URL || 'https://gestorgaio.com.br/api/sso/bridge/papagaio',
  GAIO_SSO_KEY: process.env.GAIO_SSO_KEY || 'gaio_sso_40c0db1115e9e73361d3b70d6887b2219e2b3f17',
  GAIO_API_TOKEN: process.env.GAIO_API_TOKEN || '',
  GAIO_SESSION_COOKIE: process.env.GAIO_SESSION_COOKIE || process.env.GAIO_API_COOKIE || '',
  GAIO_TIMEOUT_MS: Number(process.env.GAIO_TIMEOUT_MS) || 8000,
  // Integração EMA (https://emma.gestorgaio.com.br) — token exclusivamente no servidor (.env)
  EMA_API_URL: (process.env.EMA_API_URL || 'https://emma.gestorgaio.com.br/api/integracao/papagaio').replace(/\/$/, ''),
  EMA_API_TOKEN: (process.env.EMA_API_TOKEN || process.env.PAPAGAIO_TOKEN || '').trim(),
  EMA_TIMEOUT_MS: Number(process.env.EMA_TIMEOUT_MS) || 10000,
  // Integração Sabiá (https://sabia.gestorgaio.com.br) — token exclusivamente no servidor (.env)
  SABIA_API_URL: (process.env.SABIA_API_URL || 'https://sabia.gestorgaio.com.br').replace(/\/$/, ''),
  SABIA_PAPAGAIO_TOKEN: (process.env.SABIA_PAPAGAIO_TOKEN || process.env.SABIA_API_TOKEN || '').trim(),
  SABIA_TIMEOUT_MS: Number(process.env.SABIA_TIMEOUT_MS) || 10000
};

module.exports = env;
