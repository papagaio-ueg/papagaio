const env = require('../config/env');
const { getDb } = require('../db/database');
const gaioApiAdapter = require('../adapters/gaioApiAdapter');
const { recordIngestionLog } = require('./ingestionService');

// Credenciais opcionais mantidas apenas em memória durante a execução (nunca gravadas no SQLite/logs)
const runtimeAuth = {
  sessionCookie: '',
  bearerToken: ''
};

let lastSyncState = {
  status: 'idle',
  httpStatus: null,
  latencyMs: 0,
  lastAttemptAt: null,
  lastSuccessAt: null,
  error: null
};

function normalizeGaioUsers(rawUsers, sourceUrl, nowIso) {
  const seenIds = new Set();
  const normalized = [];
  let syntheticId = 100000;

  for (const item of rawUsers) {
    if (!item || typeof item !== 'object') continue;

    const rawName = item.nome ?? item.name ?? item.username ?? '';
    const nome = String(rawName).trim();
    if (!nome && item.id == null) continue;

    let id = Number.isFinite(Number(item.id)) ? Math.trunc(Number(item.id)) : null;
    if (id === null || seenIds.has(id)) {
      while (seenIds.has(syntheticId)) syntheticId += 1;
      id = syntheticId;
      syntheticId += 1;
    }
    seenIds.add(id);

    normalized.push({
      id,
      nome: nome || `Usuário #${id}`,
      email: item.email != null ? String(item.email) : null,
      professor: Boolean(item.professor),
      isGlobalManager: Boolean(item.isGlobalManager ?? item.is_global_manager),
      abaDanielAccess: Boolean(item.abaDanielAccess ?? item.aba_daniel_access),
      rawJson: JSON.stringify(item),
      sourceUrl,
      nowIso
    });
  }

  return normalized;
}

function persistGaioUsers(rawUsers, sourceUrl, meta = {}) {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const users = normalizeGaioUsers(rawUsers, sourceUrl, nowIso);

  const upsertUser = db.prepare(`
    INSERT INTO gaio_users
      (id, nome, email, professor, is_global_manager, aba_daniel_access, active, raw_json, source_url, first_seen_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      nome = excluded.nome,
      email = excluded.email,
      professor = excluded.professor,
      is_global_manager = excluded.is_global_manager,
      aba_daniel_access = excluded.aba_daniel_access,
      active = 1,
      raw_json = excluded.raw_json,
      source_url = excluded.source_url,
      last_seen_at = excluded.last_seen_at
  `);

  let professorsCount = 0;
  let managersCount = 0;
  let abaDanielCount = 0;

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE gaio_users SET active = 0').run();

    for (const u of users) {
      if (u.professor) professorsCount += 1;
      if (u.isGlobalManager) managersCount += 1;
      if (u.abaDanielAccess) abaDanielCount += 1;

      upsertUser.run(
        u.id,
        u.nome,
        u.email,
        u.professor ? 1 : 0,
        u.isGlobalManager ? 1 : 0,
        u.abaDanielAccess ? 1 : 0,
        u.rawJson,
        u.sourceUrl,
        u.nowIso,
        u.nowIso
      );
    }

    const namesSnapshot = JSON.stringify(users.map((u) => ({ id: u.id, nome: u.nome })));
    db.prepare(`
      INSERT INTO gaio_users_history
        (total_users, professors_count, managers_count, aba_daniel_count, source_url, status, names_snapshot_json, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      users.length,
      professorsCount,
      managersCount,
      abaDanielCount,
      sourceUrl,
      meta.status || 'success',
      namesSnapshot,
      nowIso
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  recordIngestionLog({
    provider: meta.provider || 'gaio',
    domain: 'gaio-users',
    endpoint: meta.endpoint || sourceUrl,
    status: 'success',
    records_ingested: users.length,
    latency_ms: meta.latencyMs || 0,
    details: meta.details || `Persistidos ${users.length} usuário(s) Gaio no SQLite e histórico`
  });

  lastSyncState = {
    status: meta.syncStatus || 'success',
    httpStatus: meta.httpStatus ?? 200,
    latencyMs: meta.latencyMs || 0,
    lastAttemptAt: nowIso,
    lastSuccessAt: nowIso,
    error: null
  };

  return users.length;
}

function getStoredGaioUsersPayload() {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, nome, email, professor, is_global_manager, aba_daniel_access, raw_json, source_url, first_seen_at, last_seen_at
    FROM gaio_users
    WHERE active = 1
    ORDER BY id ASC
  `).all();

  const users = rows.map((r) => {
    let extra = {};
    try {
      extra = r.raw_json ? JSON.parse(r.raw_json) : {};
    } catch (_err) {
      extra = {};
    }
    return {
      id: r.id,
      nome: r.nome,
      email: r.email,
      professor: Boolean(r.professor),
      isGlobalManager: Boolean(r.is_global_manager),
      abaDanielAccess: Boolean(r.aba_daniel_access),
      tasksCount: Number(extra.tasksCount || 0),
      doneCount: Number(extra.doneCount || 0),
      sourceUrl: r.source_url,
      firstSeenAt: r.first_seen_at,
      lastSeenAt: r.last_seen_at
    };
  });

  const historyMeta = db.prepare(`
    SELECT COUNT(*) AS snapshotsCount, MAX(recorded_at) AS lastRecordedAt
    FROM gaio_users_history
  `).get();

  const professors = users.filter((u) => u.professor).length;
  const globalManagers = users.filter((u) => u.isGlobalManager).length;
  const abaDanielAccess = users.filter((u) => u.abaDanielAccess).length;

  return {
    sourceUrl: env.GAIO_USERS_API_URL,
    total: users.length,
    users,
    summary: {
      total: users.length,
      professors,
      globalManagers,
      abaDanielAccess
    },
    history: {
      snapshotsCount: Number(historyMeta?.snapshotsCount || 0),
      lastRecordedAt: historyMeta?.lastRecordedAt || null
    },
    sync: { ...lastSyncState }
  };
}

async function syncGaioUsers(options = {}) {
  if (typeof options.sessionCookie === 'string' && options.sessionCookie.trim()) {
    runtimeAuth.sessionCookie = options.sessionCookie.trim();
  }
  if (typeof options.bearerToken === 'string' && options.bearerToken.trim()) {
    runtimeAuth.bearerToken = options.bearerToken.trim();
  }

  const nowIso = new Date().toISOString();

  try {
    const result = await gaioApiAdapter.fetchGaioUsers({
      url: options.url || env.GAIO_USERS_API_URL || env.GAIO_BRIDGE_URL,
      gaioKey: options.gaioKey || env.GAIO_SSO_KEY,
      sessionCookie: options.sessionCookie || runtimeAuth.sessionCookie,
      bearerToken: options.bearerToken || runtimeAuth.bearerToken
    });

    persistGaioUsers(result.users, result.url, {
      provider: 'gaio',
      endpoint: result.url,
      status: 'success',
      syncStatus: 'success',
      httpStatus: result.status,
      latencyMs: result.latencyMs,
      details: `HTTP ${result.status} -> ${result.users.length} usuário(s) sincronizado(s)`
    });
  } catch (err) {
    const httpStatus = Number(err.httpStatus || 0);
    const isAuthError = httpStatus === 401 || httpStatus === 403;
    const errorMsg = err.upstreamMessage || err.message || 'Falha ao consultar API de usuários Gaio';

    lastSyncState = {
      ...lastSyncState,
      status: isAuthError ? 'auth_required' : 'error',
      httpStatus,
      latencyMs: Number(err.latencyMs || 0),
      lastAttemptAt: nowIso,
      error: errorMsg
    };

    recordIngestionLog({
      provider: 'gaio',
      domain: 'gaio-users',
      endpoint: err.url || env.GAIO_USERS_API_URL,
      status: 'error',
      records_ingested: 0,
      latency_ms: Number(err.latencyMs || 0),
      details: httpStatus
        ? `HTTP ${httpStatus}: ${errorMsg}`
        : errorMsg
    });
  }

  return getStoredGaioUsersPayload();
}

function ingestManualGaioUsersJson(payload) {
  const list = Array.isArray(payload)
    ? payload
    : (payload && (payload.users || payload.items || payload.data)) || [];

  if (!Array.isArray(list) || list.length === 0) {
    return {
      ok: false,
      recordsIngested: 0
    };
  }

  const validItems = list.filter(
    (item) => item && typeof item === 'object' && (item.nome !== undefined || item.name !== undefined || item.id !== undefined)
  );

  if (validItems.length === 0) {
    return {
      ok: false,
      recordsIngested: 0
    };
  }

  const count = persistGaioUsers(validItems, env.GAIO_USERS_API_URL, {
    provider: 'manual-json',
    endpoint: 'POST /api/ingest/gaio-users',
    status: 'manual_ingest',
    syncStatus: 'manual_ingest',
    httpStatus: 200,
    latencyMs: 1,
    details: `Ingestão manual JSON: ${validItems.length} usuário(s) salvo(s) no SQLite e histórico`
  });

  return {
    ok: count > 0,
    recordsIngested: count,
    ...getStoredGaioUsersPayload()
  };
}

async function getGaioUsers({ refresh = false } = {}) {
  if (refresh || !lastSyncState.lastAttemptAt) {
    return syncGaioUsers();
  }
  return getStoredGaioUsersPayload();
}

function getGaioUsersHistory(limit = 30) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 30));
  const rows = db.prepare(`
    SELECT id, total_users, professors_count, managers_count, aba_daniel_count, source_url, status, names_snapshot_json, recorded_at
    FROM gaio_users_history
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit);

  return rows.map((row) => {
    let names = [];
    try {
      names = row.names_snapshot_json ? JSON.parse(row.names_snapshot_json) : [];
    } catch (_err) {
      names = [];
    }
    return {
      id: row.id,
      totalUsers: row.total_users,
      professorsCount: row.professors_count,
      managersCount: row.managers_count,
      abaDanielCount: row.aba_daniel_count,
      sourceUrl: row.source_url,
      status: row.status,
      names,
      recordedAt: row.recorded_at
    };
  });
}

module.exports = {
  getGaioUsers,
  syncGaioUsers,
  ingestManualGaioUsersJson,
  getGaioUsersHistory,
  getStoredGaioUsersPayload
};
