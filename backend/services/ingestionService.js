const env = require('../config/env');
const { getDb } = require('../db/database');
const { getActiveAdapter } = require('../adapters');
const gaioApiAdapter = require('../adapters/gaioApiAdapter');
const { normalizeBridgeTask } = gaioApiAdapter;

let lastExternalMeta = {
  provider: 'public',
  weather: null,
  lastSyncAt: null
};

function recordIngestionLog(logEntry) {
  const db = getDb();
  db.prepare(`
    INSERT INTO ingestion_logs (provider, domain, endpoint, status, records_ingested, latency_ms, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    logEntry.provider || 'public',
    logEntry.domain || 'all',
    logEntry.endpoint || 'unknown',
    logEntry.status || 'success',
    Number(logEntry.records_ingested) || 0,
    Math.round(Number(logEntry.latency_ms) || 0),
    logEntry.details || null,
    new Date().toISOString()
  );
}

function persistTelemetrySamples(samples) {
  const db = getDb();
  const validApps = new Set(
    db.prepare('SELECT id FROM applications').all().map((row) => row.id)
  );

  const insertSample = db.prepare(`
    INSERT INTO telemetry_samples
      (app_id, cpu_pct, ram_gb, users_count, requests_per_sec, uptime_pct, latency_ms, temperature_c, source, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateAppStatus = db.prepare(`
    UPDATE applications SET status = ? WHERE id = ?
  `);

  let inserted = 0;
  db.exec('BEGIN');
  try {
    for (const s of samples) {
      if (!validApps.has(s.app_id)) continue;
      insertSample.run(
        s.app_id,
        Number(s.cpu_pct) || 0,
        Number(s.ram_gb) || 0,
        Math.max(0, Math.round(Number(s.users_count) || 0)),
        Math.max(0, Math.round(Number(s.requests_per_sec) || 0)),
        Number(s.uptime_pct ?? 99.98),
        Number(s.latency_ms ?? 0),
        Number(s.temperature_c ?? 42),
        s.source || 'json-ingest',
        s.recorded_at || new Date().toISOString()
      );

      if (s.app_status) {
        updateAppStatus.run(s.app_status, s.app_id);
      }
      inserted += 1;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return inserted;
}

function persistKanbanTasks(tasks, options = {}) {
  const db = getDb();
  const upsertTask = db.prepare(`
    INSERT INTO kanban_tasks
      (external_id, title, status, raw_status, description, progress, priority_num, valor, custo, complexity, estimated_time, project_id, project_name, created_at_external, tag, assignee, due_date, completed_on_time, priority, week_label, source, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(external_id) DO UPDATE SET
      title = excluded.title,
      status = excluded.status,
      raw_status = excluded.raw_status,
      description = excluded.description,
      progress = excluded.progress,
      priority_num = excluded.priority_num,
      valor = excluded.valor,
      custo = excluded.custo,
      complexity = excluded.complexity,
      estimated_time = excluded.estimated_time,
      project_id = excluded.project_id,
      project_name = excluded.project_name,
      created_at_external = excluded.created_at_external,
      tag = excluded.tag,
      assignee = excluded.assignee,
      due_date = excluded.due_date,
      completed_on_time = excluded.completed_on_time,
      priority = excluded.priority,
      week_label = excluded.week_label,
      source = excluded.source,
      updated_at = excluded.updated_at
  `);

  let upserted = 0;
  const hasRealExternalSource = tasks.some((t) => t.source && t.source !== 'local-fallback');
  const isGaioBridge = Boolean(options.replaceBridgeSnapshot) || tasks.some((t) => t.source === 'gaio-bridge');
  const incomingIds = new Set();

  let todoCount = 0;
  let doingCount = 0;
  let doneCount = 0;
  let totalValor = 0;
  let progressSum = 0;
  const projectsSet = new Set();
  const statusBreakdown = {};

  db.exec('BEGIN');
  try {
    if (hasRealExternalSource) {
      db.prepare("DELETE FROM kanban_tasks WHERE source = 'local-fallback'").run();
    }
    if (isGaioBridge && tasks.length > 0) {
      db.prepare("DELETE FROM kanban_tasks WHERE source = 'jsonplaceholder.typicode.com'").run();
    }

    for (const t of tasks) {
      const extId = String(t.external_id);
      incomingIds.add(extId);

      const status = ['todo', 'doing', 'done'].includes(t.status) ? t.status : 'todo';
      const rawStatus = t.raw_status || (status === 'done' ? 'Concluída' : status === 'doing' ? 'Em Progresso' : 'Em Espera');
      const progress = Math.max(0, Math.min(100, Math.round(Number(t.progress ?? (status === 'done' ? 100 : 0)))));
      const valor = Number(t.valor) || 0;
      const projectName = t.project_name || t.tag || 'Backend';

      if (status === 'todo') todoCount += 1;
      else if (status === 'doing') doingCount += 1;
      else doneCount += 1;

      totalValor += valor;
      progressSum += progress;
      projectsSet.add(projectName);
      statusBreakdown[rawStatus] = (statusBreakdown[rawStatus] || 0) + 1;

      upsertTask.run(
        extId,
        String(t.title || 'Tarefa sem título'),
        status,
        rawStatus,
        t.description != null ? String(t.description) : null,
        progress,
        t.priority_num ?? null,
        valor,
        Number(t.custo) || 0,
        t.complexity || null,
        t.estimated_time || null,
        t.project_id ?? null,
        projectName,
        t.created_at_external || null,
        String(t.tag || projectName || 'Backend'),
        t.assignee || null,
        t.due_date || null,
        t.completed_on_time === undefined ? null : t.completed_on_time,
        t.priority || 'normal',
        t.week_label || 'Semana 4 (Atual)',
        t.source || 'json-ingest',
        t.updated_at || new Date().toISOString()
      );
      upserted += 1;
    }

    if (isGaioBridge && incomingIds.size > 0) {
      const existingRows = db.prepare("SELECT id, external_id FROM kanban_tasks WHERE source = 'gaio-bridge'").all();
      const deleteStmt = db.prepare('DELETE FROM kanban_tasks WHERE id = ?');
      for (const row of existingRows) {
        if (!incomingIds.has(row.external_id)) {
          deleteStmt.run(row.id);
        }
      }

      const avgProgress = upserted > 0 ? Math.round((progressSum / upserted) * 10) / 10 : 0;
      db.prepare(`
        INSERT INTO gaio_tasks_history
          (total_tasks, todo_count, doing_count, done_count, projects_count, total_valor, avg_progress, status_breakdown_json, source_url, snapshot_timestamp, recorded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        upserted,
        todoCount,
        doingCount,
        doneCount,
        projectsSet.size,
        totalValor,
        avgProgress,
        JSON.stringify(statusBreakdown),
        options.sourceUrl || env.GAIO_BRIDGE_URL,
        options.snapshotTimestamp || new Date().toISOString(),
        new Date().toISOString()
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return upserted;
}

async function syncExternalTelemetry(runtimeStats = {}, providerOverride = null) {
  const adapter = getActiveAdapter(providerOverride);
  try {
    const { samples, logs, externalMeta } = await adapter.fetchTelemetrySnapshot(runtimeStats);
    const inserted = persistTelemetrySamples(samples);
    for (const l of logs) {
      recordIngestionLog(l);
    }
    lastExternalMeta = {
      ...lastExternalMeta,
      ...(externalMeta || {}),
      provider: adapter.name,
      lastSyncAt: new Date().toISOString()
    };
    return {
      ok: true,
      provider: adapter.name,
      recordsIngested: inserted,
      samples,
      externalMeta: lastExternalMeta
    };
  } catch (err) {
    recordIngestionLog({
      provider: adapter.name,
      domain: 'telemetry',
      endpoint: 'adapter.fetchTelemetrySnapshot',
      status: 'error',
      records_ingested: 0,
      latency_ms: 0,
      details: err.message
    });
    throw err;
  }
}

async function syncExternalKanban(providerOverride = null) {
  const shouldUseGaioBridge =
    providerOverride !== 'public' &&
    (providerOverride === 'gaio' || Boolean(env.GAIO_SSO_KEY));

  if (shouldUseGaioBridge) {
    try {
      const { tasks, bridgeMeta, log } = await gaioApiAdapter.fetchBridgeTasks();
      const upserted = persistKanbanTasks(tasks, {
        replaceBridgeSnapshot: true,
        sourceUrl: log.endpoint,
        snapshotTimestamp: bridgeMeta.timestamp
      });
      if (log) recordIngestionLog(log);
      lastExternalMeta.lastSyncAt = new Date().toISOString();
      lastExternalMeta.bridge = bridgeMeta;
      return {
        ok: true,
        provider: 'gaio',
        recordsIngested: upserted,
        bridgeMeta
      };
    } catch (err) {
      recordIngestionLog({
        provider: 'gaio',
        domain: 'kanban',
        endpoint: err.url || env.GAIO_BRIDGE_URL,
        status: 'error',
        records_ingested: 0,
        latency_ms: Number(err.latencyMs || 0),
        details: err.upstreamMessage || err.message
      });

      const db = getDb();
      const cachedBridgeCount = db.prepare("SELECT COUNT(*) AS total FROM kanban_tasks WHERE source = 'gaio-bridge'").get().total;
      if (cachedBridgeCount > 0 || providerOverride === 'gaio') {
        if (cachedBridgeCount > 0) {
          return {
            ok: false,
            provider: 'gaio',
            cached: true,
            recordsIngested: 0,
            cachedTasks: cachedBridgeCount,
            error: err.upstreamMessage || err.message
          };
        }
        throw err;
      }
      // Fallback apenas se não houver dados reais do GAIO em cache ainda
    }
  }

  const adapter = getActiveAdapter(providerOverride);
  try {
    const { tasks, log } = await adapter.fetchKanbanTasks();
    const upserted = persistKanbanTasks(tasks);
    if (log) recordIngestionLog(log);
    lastExternalMeta.lastSyncAt = new Date().toISOString();
    return {
      ok: true,
      provider: adapter.name,
      recordsIngested: upserted
    };
  } catch (err) {
    recordIngestionLog({
      provider: adapter.name,
      domain: 'kanban',
      endpoint: 'adapter.fetchKanbanTasks',
      status: 'error',
      records_ingested: 0,
      latency_ms: 0,
      details: err.message
    });
    throw err;
  }
}

async function syncAll(runtimeStats = {}, providerOverride = null) {
  const [telemetry, kanban] = await Promise.all([
    syncExternalTelemetry(runtimeStats, providerOverride),
    syncExternalKanban(providerOverride)
  ]);

  return {
    ok: true,
    syncedAt: new Date().toISOString(),
    provider: telemetry.provider,
    telemetry: { recordsIngested: telemetry.recordsIngested },
    kanban: { recordsIngested: kanban.recordsIngested },
    externalMeta: lastExternalMeta
  };
}

/**
 * Ingestão direta de JSON via rota POST /api/ingest/telemetry
 * Aceita um objeto ou array de métricas JSON (pronto para receber webhooks/push do Gaio).
 */
function ingestManualTelemetryJson(payload) {
  const items = Array.isArray(payload) ? payload : (Array.isArray(payload?.samples) ? payload.samples : [payload]);
  const nowIso = new Date().toISOString();

  const normalized = items
    .filter((item) => item && typeof item === 'object' && item.app_id)
    .map((item) => ({
      app_id: String(item.app_id),
      cpu_pct: Math.max(0, Math.min(100, Number(item.cpu_pct ?? item.cpu ?? 0))),
      ram_gb: Math.max(0, Number(item.ram_gb ?? item.ram ?? 0)),
      users_count: Math.max(0, Math.round(Number(item.users_count ?? item.users ?? 0))),
      requests_per_sec: Math.max(0, Math.round(Number(item.requests_per_sec ?? item.requests ?? 0))),
      uptime_pct: Math.max(0, Math.min(100, Number(item.uptime_pct ?? item.uptime ?? 99.98))),
      latency_ms: Math.max(0, Number(item.latency_ms ?? item.latency ?? 0)),
      temperature_c: Number(item.temperature_c ?? item.temperature ?? 42),
      source: String(item.source || 'json-ingest'),
      recorded_at: item.recorded_at || nowIso,
      app_status: item.status || 'online'
    }));

  const inserted = persistTelemetrySamples(normalized);

  recordIngestionLog({
    provider: 'manual-json',
    domain: 'telemetry',
    endpoint: 'POST /api/ingest/telemetry',
    status: inserted > 0 ? 'success' : 'error',
    records_ingested: inserted,
    latency_ms: 1,
    details: inserted > 0
      ? `Ingestão direta via JSON: ${inserted} amostra(s) gravada(s)`
      : 'Nenhum registro válido encontrado (verifique o campo app_id)'
  });

  return { ok: inserted > 0, recordsIngested: inserted };
}

/**
 * Ingestão direta de JSON via rota POST /api/ingest/kanban
 */
function ingestManualKanbanJson(payload) {
  const items = Array.isArray(payload) ? payload : (Array.isArray(payload?.tasks) ? payload.tasks : [payload]);
  const nowIso = new Date().toISOString();

  const normalized = items
    .filter((item) => item && typeof item === 'object' && item.title)
    .map((item, idx) => ({
      external_id: String(item.external_id || item.id || `json-task-${Date.now()}-${idx}`),
      title: String(item.title),
      status: ['todo', 'doing', 'done'].includes(item.status) ? item.status : 'todo',
      tag: String(item.tag || 'Backend'),
      assignee: item.assignee || null,
      due_date: item.due_date || null,
      completed_on_time: item.completed_on_time ?? null,
      priority: item.priority || 'normal',
      week_label: item.week_label || 'Semana 4 (Atual)',
      source: String(item.source || 'json-ingest'),
      updated_at: nowIso
    }));

  const upserted = persistKanbanTasks(normalized);

  recordIngestionLog({
    provider: 'manual-json',
    domain: 'kanban',
    endpoint: 'POST /api/ingest/kanban',
    status: upserted > 0 ? 'success' : 'error',
    records_ingested: upserted,
    latency_ms: 1,
    details: `Ingestão direta via JSON: ${upserted} tarefa(s) sincronizada(s)`
  });

  return { ok: upserted > 0, recordsIngested: upserted };
}

/**
 * Ingestão direta de JSON no formato oficial do GAIO Bridge (POST /api/ingest/gaio-tasks)
 */
function ingestManualGaioTasksJson(payload) {
  const rawItems = Array.isArray(payload)
    ? payload
    : (payload && Array.isArray(payload.data) ? payload.data : (payload && (payload.tasks || payload.items)) || []);

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { ok: false, recordsIngested: 0 };
  }

  const nowIso = new Date().toISOString();
  const normalized = rawItems
    .filter((item) => item && typeof item === 'object' && (item.titulo || item.title))
    .map((item, idx) => normalizeBridgeTask(item, nowIso, idx, 'gaio-bridge'));

  if (normalized.length === 0) {
    return { ok: false, recordsIngested: 0 };
  }

  const upserted = persistKanbanTasks(normalized, {
    replaceBridgeSnapshot: true,
    sourceUrl: 'POST /api/ingest/gaio-tasks',
    snapshotTimestamp: payload?.timestamp || nowIso
  });

  recordIngestionLog({
    provider: 'manual-json',
    domain: 'kanban',
    endpoint: 'POST /api/ingest/gaio-tasks',
    status: 'success',
    records_ingested: upserted,
    latency_ms: 1,
    details: `Ingestão direta JSON GAIO Bridge: ${upserted} tarefa(s) sincronizada(s)`
  });

  return { ok: upserted > 0, recordsIngested: upserted };
}

function getIngestionLogs(limit = 20) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const logs = db.prepare(`
    SELECT id, provider, domain, endpoint, status, records_ingested, latency_ms, details, created_at
    FROM ingestion_logs
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit);

  const totals = db.prepare(`
    SELECT
      COUNT(*) AS totalRuns,
      COALESCE(SUM(records_ingested), 0) AS totalRecords,
      COALESCE(SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END), 0) AS successRuns
    FROM ingestion_logs
  `).get();

  return {
    logs,
    summary: totals,
    externalMeta: lastExternalMeta
  };
}

function getLastExternalMeta() {
  return lastExternalMeta;
}

module.exports = {
  recordIngestionLog,
  syncExternalTelemetry,
  syncExternalKanban,
  syncAll,
  ingestManualTelemetryJson,
  ingestManualKanbanJson,
  ingestManualGaioTasksJson,
  getIngestionLogs,
  getLastExternalMeta
};
