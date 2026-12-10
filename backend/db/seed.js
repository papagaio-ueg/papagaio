const crypto = require('crypto');
const { getDb } = require('./database');

const DEFAULT_APPLICATIONS = [
  {
    id: 'api',
    name: 'Gaio Core API',
    full_name: 'Gaio Core API (JSONPlaceholder Probe)',
    icon: '⚡',
    tech: 'REST JSON • Public API Adapter',
    port: 'HTTPS :443',
    ram_capacity_gb: 8.0,
    source_url: 'https://jsonplaceholder.typicode.com/posts?_limit=5'
  },
  {
    id: 'db',
    name: 'PostgreSQL DB',
    full_name: 'Database Cluster (DummyJSON Probe)',
    icon: '🐘',
    tech: 'SQLite Local • DummyJSON Feed',
    port: 'Local :5432',
    ram_capacity_gb: 12.0,
    source_url: 'https://dummyjson.com/products?limit=5'
  },
  {
    id: 'auth',
    name: 'Gaio Auth & SSO',
    full_name: 'Auth & Users Service (RandomUser / JSONPlaceholder)',
    icon: '🔐',
    tech: 'Node.js • Token / Scrypt Engine',
    port: 'HTTPS :8080',
    ram_capacity_gb: 4.0,
    source_url: 'https://jsonplaceholder.typicode.com/users'
  },
  {
    id: 'frontend',
    name: 'Frontend Web',
    full_name: 'Papagaio Web & Express Server (Host OS)',
    icon: '💻',
    tech: 'Node.js 26 • Express + Static UI',
    port: 'Local :3000',
    ram_capacity_gb: 4.0,
    source_url: 'local://node-os-metrics'
  },
  {
    id: 'worker',
    name: 'Worker Jobs',
    full_name: 'Worker Jobs & Open-Meteo Telemetry',
    icon: '⚙️',
    tech: 'Ingestion Pipeline • Open-Meteo API',
    port: 'HTTPS :443',
    ram_capacity_gb: 4.0,
    source_url: 'https://api.open-meteo.com/v1/forecast?latitude=-16.3285&longitude=-48.9534&current=temperature_2m,wind_speed_10m'
  }
];

const APP_BASELINES = {
  api:      { cpuBase: 46, cpuAmp: 28, ramBase: 4.6, ramAmp: 2.2, usersBase: 260, reqBase: 520 },
  db:       { cpuBase: 54, cpuAmp: 26, ramBase: 8.2, ramAmp: 2.8, usersBase: 190, reqBase: 410 },
  auth:     { cpuBase: 31, cpuAmp: 20, ramBase: 2.1, ramAmp: 1.1, usersBase: 210, reqBase: 260 },
  frontend: { cpuBase: 38, cpuAmp: 24, ramBase: 2.4, ramAmp: 1.1, usersBase: 280, reqBase: 490 },
  worker:   { cpuBase: 49, cpuAmp: 25, ramBase: 2.6, ramAmp: 1.0, usersBase: 85,  reqBase: 180 }
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

function deterministicWave(seedIndex, phase = 0) {
  return Math.sin(seedIndex * 0.7 + phase) * 0.65 + Math.cos(seedIndex * 1.3 + phase) * 0.35;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function seedDatabase() {
  const db = getDb();
  const now = new Date();
  const nowIso = now.toISOString();

  // 1. Seed applications (upsert metadata)
  const upsertApp = db.prepare(`
    INSERT INTO applications (id, name, full_name, icon, tech, port, ram_capacity_gb, source_url, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'online', ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      full_name = excluded.full_name,
      icon = excluded.icon,
      tech = excluded.tech,
      port = excluded.port,
      ram_capacity_gb = excluded.ram_capacity_gb,
      source_url = excluded.source_url
  `);

  for (const app of DEFAULT_APPLICATIONS) {
    upsertApp.run(
      app.id,
      app.name,
      app.full_name,
      app.icon,
      app.tech,
      app.port,
      app.ram_capacity_gb,
      app.source_url,
      nowIso
    );
  }

  // 2. Seed demo user if none exists
  const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get('aluno@ueg.br');
  if (!existingUser) {
    db.prepare(`
      INSERT INTO users (name, email, password_hash, avatar, avatar_type, verified, created_at, updated_at)
      VALUES (?, ?, ?, NULL, 'initials', 1, ?, ?)
    `).run('Estudante Gaio', 'aluno@ueg.br', hashPassword('123456'), nowIso, nowIso);
  }

  // 3. Seed historical telemetry data if table is empty (covers 12 months, 30 days, 7 days, and 24 hours)
  const sampleCount = db.prepare('SELECT COUNT(*) AS total FROM telemetry_samples').get().total;
  if (sampleCount === 0) {
    const insertSample = db.prepare(`
      INSERT INTO telemetry_samples
        (app_id, cpu_pct, ram_gb, users_count, requests_per_sec, uptime_pct, latency_ms, temperature_c, source, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'seed', ?)
    `);

    const appCapacities = Object.fromEntries(DEFAULT_APPLICATIONS.map(a => [a.id, a.ram_capacity_gb]));
    const appIds = Object.keys(APP_BASELINES);

    db.exec('BEGIN');
    try {
      // A) Last 12 months (1 point every 5 days for months 2..12 ago -> ~66 points/app)
      for (let daysAgo = 350; daysAgo >= 31; daysAgo -= 5) {
        const ts = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
        const seasonal = Math.sin((365 - daysAgo) / 58) * 0.25;

        appIds.forEach((appId, idx) => {
          const b = APP_BASELINES[appId];
          const wave = deterministicWave(daysAgo + idx * 3, idx) + seasonal;
          const cpu = round1(clamp(b.cpuBase + wave * b.cpuAmp, 8, 94));
          const ram = round1(clamp(b.ramBase + wave * b.ramAmp, 0.6, appCapacities[appId] * 0.96));
          const users = Math.max(15, Math.round(b.usersBase + wave * (b.usersBase * 0.45)));
          const reqs = Math.max(20, Math.round(b.reqBase + wave * (b.reqBase * 0.4)));
          const uptime = round1(clamp(99.7 + Math.abs(wave) * 0.28, 98.5, 100));
          const latency = round1(clamp(45 + cpu * 1.4, 18, 280));
          const temp = round1(clamp(34 + cpu * 0.34, 32, 78));

          insertSample.run(appId, cpu, ram, users, reqs, uptime, latency, temp, ts.toISOString());
        });
      }

      // B) Last 30 days up to 2 days ago (2 points per day -> 56 points/app)
      for (let daysAgo = 30; daysAgo >= 2; daysAgo -= 1) {
        for (const hourOffset of [10, 18]) {
          const ts = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
          ts.setUTCHours(hourOffset, 0, 0, 0);
          const isWeekend = ts.getUTCDay() === 0 || ts.getUTCDay() === 6;
          const weekendFactor = isWeekend ? -0.45 : 0.15;

          appIds.forEach((appId, idx) => {
            const b = APP_BASELINES[appId];
            const wave = deterministicWave(daysAgo * 2 + hourOffset, idx) + weekendFactor;
            const cpu = round1(clamp(b.cpuBase + wave * b.cpuAmp, 10, 95));
            const ram = round1(clamp(b.ramBase + wave * b.ramAmp, 0.8, appCapacities[appId] * 0.96));
            const users = Math.max(18, Math.round(b.usersBase + wave * (b.usersBase * 0.45)));
            const reqs = Math.max(30, Math.round(b.reqBase + wave * (b.reqBase * 0.42)));
            const uptime = round1(clamp(99.85 + (wave * 0.12), 99.0, 100));
            const latency = round1(clamp(40 + cpu * 1.35, 15, 260));
            const temp = round1(clamp(35 + cpu * 0.33, 33, 76));

            insertSample.run(appId, cpu, ram, users, reqs, uptime, latency, temp, ts.toISOString());
          });
        }
      }

      // C) Last 24 hours (hourly points)
      for (let hoursAgo = 24; hoursAgo >= 1; hoursAgo -= 1) {
        const ts = new Date(now.getTime() - hoursAgo * 60 * 60 * 1000);
        const localHour = ts.getHours();
        // Realistic daily traffic curve: lower overnight (0-6h), peaks afternoon (12-17h)
        const dailyCurve = Math.sin(((localHour - 7) / 24) * Math.PI * 2);

        appIds.forEach((appId, idx) => {
          const b = APP_BASELINES[appId];
          const wave = dailyCurve * 0.8 + deterministicWave(hoursAgo, idx) * 0.25;
          const cpu = round1(clamp(b.cpuBase + wave * b.cpuAmp, 8, 93));
          const ram = round1(clamp(b.ramBase + wave * b.ramAmp, 0.7, appCapacities[appId] * 0.95));
          const users = Math.max(12, Math.round(b.usersBase + wave * (b.usersBase * 0.55)));
          const reqs = Math.max(25, Math.round(b.reqBase + wave * (b.reqBase * 0.5)));
          const uptime = round1(clamp(99.92 + (wave * 0.06), 99.2, 100));
          const latency = round1(clamp(35 + cpu * 1.25, 14, 240));
          const temp = round1(clamp(34 + cpu * 0.32, 32, 74));

          insertSample.run(appId, cpu, ram, users, reqs, uptime, latency, temp, ts.toISOString());
        });
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

module.exports = { seedDatabase, DEFAULT_APPLICATIONS };
