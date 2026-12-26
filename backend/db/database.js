const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const env = require('../config/env');

let dbInstance = null;

function ensureColumn(db, tableName, columnName, columnDef) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
  const exists = columns.some((c) => c.name === columnName);
  if (!exists) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      avatar TEXT,
      avatar_type TEXT NOT NULL DEFAULT 'initials',
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verification_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      code TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      full_name TEXT NOT NULL,
      icon TEXT NOT NULL,
      tech TEXT NOT NULL,
      port TEXT NOT NULL,
      ram_capacity_gb REAL NOT NULL,
      source_url TEXT,
      status TEXT NOT NULL DEFAULT 'online',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telemetry_samples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_id TEXT NOT NULL,
      cpu_pct REAL NOT NULL,
      ram_gb REAL NOT NULL,
      users_count INTEGER NOT NULL DEFAULT 0,
      requests_per_sec INTEGER NOT NULL DEFAULT 0,
      uptime_pct REAL NOT NULL DEFAULT 99.98,
      latency_ms REAL NOT NULL DEFAULT 0,
      temperature_c REAL NOT NULL DEFAULT 42.0,
      source TEXT NOT NULL DEFAULT 'seed',
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (app_id) REFERENCES applications(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_telemetry_app_time
      ON telemetry_samples (app_id, recorded_at DESC);

    CREATE INDEX IF NOT EXISTS idx_telemetry_recorded_at
      ON telemetry_samples (recorded_at DESC);

    CREATE TABLE IF NOT EXISTS kanban_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_id TEXT UNIQUE,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('todo', 'doing', 'done')),
      raw_status TEXT,
      description TEXT,
      progress INTEGER NOT NULL DEFAULT 0,
      priority_num INTEGER,
      valor REAL NOT NULL DEFAULT 0,
      custo REAL NOT NULL DEFAULT 0,
      complexity TEXT,
      estimated_time TEXT,
      project_id INTEGER,
      project_name TEXT,
      created_at_external TEXT,
      tag TEXT NOT NULL,
      assignee TEXT,
      due_date TEXT,
      completed_on_time INTEGER,
      priority TEXT NOT NULL DEFAULT 'normal',
      week_label TEXT NOT NULL DEFAULT 'Semana 4 (Atual)',
      source TEXT NOT NULL DEFAULT 'public-api',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_kanban_status
      ON kanban_tasks (status);

    CREATE TABLE IF NOT EXISTS gaio_tasks_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total_tasks INTEGER NOT NULL DEFAULT 0,
      todo_count INTEGER NOT NULL DEFAULT 0,
      doing_count INTEGER NOT NULL DEFAULT 0,
      done_count INTEGER NOT NULL DEFAULT 0,
      projects_count INTEGER NOT NULL DEFAULT 0,
      total_valor REAL NOT NULL DEFAULT 0,
      avg_progress REAL NOT NULL DEFAULT 0,
      status_breakdown_json TEXT,
      source_url TEXT NOT NULL,
      snapshot_timestamp TEXT,
      recorded_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_gaio_tasks_history_time
      ON gaio_tasks_history (recorded_at DESC);

    CREATE TABLE IF NOT EXISTS ingestion_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider TEXT NOT NULL,
      domain TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      status TEXT NOT NULL,
      records_ingested INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ingestion_created_at
      ON ingestion_logs (created_at DESC);

    CREATE TABLE IF NOT EXISTS gaio_users (
      id INTEGER PRIMARY KEY,
      nome TEXT NOT NULL,
      email TEXT,
      professor INTEGER NOT NULL DEFAULT 0,
      is_global_manager INTEGER NOT NULL DEFAULT 0,
      aba_daniel_access INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      raw_json TEXT,
      source_url TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gaio_users_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total_users INTEGER NOT NULL DEFAULT 0,
      professors_count INTEGER NOT NULL DEFAULT 0,
      managers_count INTEGER NOT NULL DEFAULT 0,
      aba_daniel_count INTEGER NOT NULL DEFAULT 0,
      source_url TEXT NOT NULL,
      status TEXT NOT NULL,
      names_snapshot_json TEXT,
      recorded_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_gaio_users_history_time
      ON gaio_users_history (recorded_at DESC);

    CREATE TABLE IF NOT EXISTS ema_summary_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      aguardando_analise INTEGER NOT NULL DEFAULT 0,
      em_analise INTEGER NOT NULL DEFAULT 0,
      em_diligencia INTEGER NOT NULL DEFAULT 0,
      aprovadas INTEGER NOT NULL DEFAULT 0,
      recusadas INTEGER NOT NULL DEFAULT 0,
      apagadas INTEGER NOT NULL DEFAULT 0,
      gerado_em TEXT NOT NULL,
      source_url TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ema_summary_history_time
      ON ema_summary_history (recorded_at DESC);

    CREATE TABLE IF NOT EXISTS ema_aprovadas (
      id INTEGER PRIMARY KEY,
      nome TEXT NOT NULL,
      natureza TEXT,
      criada_em TEXT,
      aprovada_em TEXT,
      lead_time_hours REAL,
      source_url TEXT NOT NULL,
      synced_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ema_aprovadas_date
      ON ema_aprovadas (aprovada_em DESC);

    CREATE TABLE IF NOT EXISTS ema_encerradas (
      id INTEGER PRIMARY KEY,
      encerramento TEXT NOT NULL CHECK (encerramento IN ('REPROVADA', 'CANCELADA')),
      natureza TEXT,
      nota REAL,
      criada_em TEXT,
      encerrada_em TEXT,
      lead_time_hours REAL,
      source_url TEXT NOT NULL,
      synced_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ema_encerradas_date
      ON ema_encerradas (encerrada_em DESC);

    CREATE INDEX IF NOT EXISTS idx_ema_encerradas_tipo
      ON ema_encerradas (encerramento);
  `);

  // Migrações idempotentes para bancos SQLite já existentes
  ensureColumn(db, 'kanban_tasks', 'raw_status', 'TEXT');
  ensureColumn(db, 'kanban_tasks', 'description', 'TEXT');
  ensureColumn(db, 'kanban_tasks', 'progress', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'kanban_tasks', 'priority_num', 'INTEGER');
  ensureColumn(db, 'kanban_tasks', 'valor', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'kanban_tasks', 'custo', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'kanban_tasks', 'complexity', 'TEXT');
  ensureColumn(db, 'kanban_tasks', 'estimated_time', 'TEXT');
  ensureColumn(db, 'kanban_tasks', 'project_id', 'INTEGER');
  ensureColumn(db, 'kanban_tasks', 'project_name', 'TEXT');
  ensureColumn(db, 'kanban_tasks', 'created_at_external', 'TEXT');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_kanban_project
      ON kanban_tasks (project_name);
    CREATE INDEX IF NOT EXISTS idx_kanban_source
      ON kanban_tasks (source);
  `);
}

function getDb() {
  if (dbInstance) return dbInstance;

  const dbDir = path.dirname(env.SQLITE_PATH);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  dbInstance = new DatabaseSync(env.SQLITE_PATH);
  initSchema(dbInstance);
  return dbInstance;
}

module.exports = { getDb };
