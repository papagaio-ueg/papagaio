const env = require('../config/env');
const { getDb } = require('../db/database');
const emaApiAdapter = require('../adapters/emaApiAdapter');
const { recordIngestionLog } = require('./ingestionService');

let lastSyncState = {
  status: env.EMA_API_TOKEN ? 'idle' : 'unconfigured',
  httpStatus: null,
  retryAfterSec: null,
  latencyMs: 0,
  pagesFetched: 0,
  lastAttemptAt: null,
  lastSuccessAt: null,
  error: null
};

function computeLeadTimeHours(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  const diffHours = (endMs - startMs) / 3600000;
  if (diffHours < 0) return null;
  return Math.round(diffHours * 10) / 10;
}

function normalizeNatureza(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim().toUpperCase();
  if (!trimmed) return null;
  if (trimmed === 'TI' || trimmed === 'TCC') return trimmed;
  return trimmed;
}

function normalizeEncerramento(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'REPROVADA' || s === 'CANCELADA') return s;
  return null;
}

function normalizeAprovadaItem(item, sourceUrl, syncedAt) {
  if (!item || typeof item !== 'object') return null;
  const id = Number(item.id);
  if (!Number.isFinite(id)) return null;

  const criadaEm = item.criadaEm ? String(item.criadaEm) : null;
  const aprovadaEm = item.aprovadaEm ? String(item.aprovadaEm) : null;

  return {
    id: Math.trunc(id),
    nome: String(item.nome || `Demanda #${Math.trunc(id)}`).trim(),
    natureza: normalizeNatureza(item.natureza),
    criadaEm,
    aprovadaEm,
    leadTimeHours: computeLeadTimeHours(criadaEm, aprovadaEm),
    sourceUrl,
    syncedAt
  };
}

function normalizeEncerradaItem(item, sourceUrl, syncedAt) {
  if (!item || typeof item !== 'object') return null;
  const id = Number(item.id);
  const encerramento = normalizeEncerramento(item.encerramento);
  if (!Number.isFinite(id) || !encerramento) return null;

  const criadaEm = item.criadaEm ? String(item.criadaEm) : null;
  const encerradaEm = item.encerradaEm ? String(item.encerradaEm) : null;
  const rawNota = item.nota;
  const nota = encerramento === 'REPROVADA' && rawNota !== null && rawNota !== undefined && Number.isFinite(Number(rawNota))
    ? Math.round(Number(rawNota) * 100) / 100
    : null;

  return {
    id: Math.trunc(id),
    encerramento,
    natureza: normalizeNatureza(item.natureza),
    nota,
    criadaEm,
    encerradaEm,
    leadTimeHours: computeLeadTimeHours(criadaEm, encerradaEm),
    sourceUrl,
    syncedAt
  };
}

function persistEmaSnapshot({ resumo = null, aprovadas = null, encerradas = null }, meta = {}) {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const sourceUrl = meta.sourceUrl || env.EMA_API_URL;
  const replaceSnapshot = meta.replaceSnapshot !== false;

  let resumoInserted = 0;
  let aprovadasCount = 0;
  let encerradasCount = 0;

  db.exec('BEGIN');
  try {
    if (resumo && typeof resumo === 'object') {
      db.prepare(`
        INSERT INTO ema_summary_history
          (aguardando_analise, em_analise, em_diligencia, aprovadas, recusadas, apagadas, gerado_em, source_url, recorded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        Math.max(0, Math.round(Number(resumo.aguardandoAnalise) || 0)),
        Math.max(0, Math.round(Number(resumo.emAnalise) || 0)),
        Math.max(0, Math.round(Number(resumo.emDiligencia) || 0)),
        Math.max(0, Math.round(Number(resumo.aprovadas) || 0)),
        Math.max(0, Math.round(Number(resumo.recusadas) || 0)),
        Math.max(0, Math.round(Number(resumo.apagadas) || 0)),
        resumo.geradoEm ? String(resumo.geradoEm) : nowIso,
        meta.resumoUrl || `${sourceUrl}/resumo`,
        nowIso
      );
      resumoInserted = 1;
    }

    if (Array.isArray(aprovadas)) {
      const normalizedAprovadas = aprovadas
        .map((item) => normalizeAprovadaItem(item, meta.aprovadasUrl || `${sourceUrl}/aprovadas`, nowIso))
        .filter(Boolean);

      const upsertAprovada = db.prepare(`
        INSERT INTO ema_aprovadas
          (id, nome, natureza, criada_em, aprovada_em, lead_time_hours, source_url, synced_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          nome = excluded.nome,
          natureza = excluded.natureza,
          criada_em = excluded.criada_em,
          aprovada_em = excluded.aprovada_em,
          lead_time_hours = excluded.lead_time_hours,
          source_url = excluded.source_url,
          synced_at = excluded.synced_at
      `);

      const incomingIds = new Set();
      for (const item of normalizedAprovadas) {
        incomingIds.add(item.id);
        upsertAprovada.run(
          item.id,
          item.nome,
          item.natureza,
          item.criadaEm,
          item.aprovadaEm,
          item.leadTimeHours,
          item.sourceUrl,
          item.syncedAt
        );
        aprovadasCount += 1;
      }

      if (replaceSnapshot) {
        const existing = db.prepare('SELECT id FROM ema_aprovadas').all();
        const delStmt = db.prepare('DELETE FROM ema_aprovadas WHERE id = ?');
        for (const row of existing) {
          if (!incomingIds.has(row.id)) delStmt.run(row.id);
        }
      }
    }

    if (Array.isArray(encerradas)) {
      const normalizedEncerradas = encerradas
        .map((item) => normalizeEncerradaItem(item, meta.encerradasUrl || `${sourceUrl}/encerradas`, nowIso))
        .filter(Boolean);

      const upsertEncerrada = db.prepare(`
        INSERT INTO ema_encerradas
          (id, encerramento, natureza, nota, criada_em, encerrada_em, lead_time_hours, source_url, synced_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          encerramento = excluded.encerramento,
          natureza = excluded.natureza,
          nota = excluded.nota,
          criada_em = excluded.criada_em,
          encerrada_em = excluded.encerrada_em,
          lead_time_hours = excluded.lead_time_hours,
          source_url = excluded.source_url,
          synced_at = excluded.synced_at
      `);

      const incomingIds = new Set();
      for (const item of normalizedEncerradas) {
        incomingIds.add(item.id);
        upsertEncerrada.run(
          item.id,
          item.encerramento,
          item.natureza,
          item.nota,
          item.criadaEm,
          item.encerradaEm,
          item.leadTimeHours,
          item.sourceUrl,
          item.syncedAt
        );
        encerradasCount += 1;
      }

      if (replaceSnapshot) {
        const existing = db.prepare('SELECT id FROM ema_encerradas').all();
        const delStmt = db.prepare('DELETE FROM ema_encerradas WHERE id = ?');
        for (const row of existing) {
          if (!incomingIds.has(row.id)) delStmt.run(row.id);
        }
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const totalRecords = resumoInserted + aprovadasCount + encerradasCount;
  recordIngestionLog({
    provider: meta.provider || 'ema',
    domain: 'ema',
    endpoint: meta.endpoint || sourceUrl,
    status: 'success',
    records_ingested: totalRecords,
    latency_ms: meta.latencyMs || 0,
    details: meta.details || `EMA sincronizado: ${resumoInserted} resumo, ${aprovadasCount} aprovada(s), ${encerradasCount} encerrada(s)`
  });

  lastSyncState = {
    status: meta.syncStatus || 'success',
    httpStatus: meta.httpStatus ?? 200,
    retryAfterSec: null,
    latencyMs: meta.latencyMs || 0,
    pagesFetched: meta.pagesFetched || 0,
    lastAttemptAt: nowIso,
    lastSuccessAt: nowIso,
    error: null
  };

  return {
    resumoInserted,
    aprovadasCount,
    encerradasCount,
    totalRecords
  };
}

function extractYearMonth(isoString) {
  if (!isoString) return null;
  const match = String(isoString).match(/^(\d{4}-\d{2})/);
  return match ? match[1] : null;
}

function formatYearMonthLabel(ym) {
  const [year, month] = ym.split('-');
  const monthsPt = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const idx = Number(month) - 1;
  const shortYear = year.slice(-2);
  return monthsPt[idx] ? `${monthsPt[idx]}/${shortYear}` : ym;
}

function summarizeLeadTimes(values) {
  if (!values.length) {
    return { count: 0, avgHours: null, medianHours: null, minHours: null, maxHours: null, avgDays: null };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const avgHours = Math.round((sum / sorted.length) * 10) / 10;
  const mid = Math.floor(sorted.length / 2);
  const medianHours = sorted.length % 2 === 0
    ? Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10
    : sorted[mid];

  return {
    count: sorted.length,
    avgHours,
    medianHours,
    minHours: sorted[0],
    maxHours: sorted[sorted.length - 1],
    avgDays: Math.round((avgHours / 24) * 10) / 10
  };
}

function buildAnalytics(resumo, aprovadasRows, encerradasRows) {
  const monthlyMap = new Map();
  const ensureMonth = (ym) => {
    if (!monthlyMap.has(ym)) {
      monthlyMap.set(ym, { aprovadas: 0, reprovadas: 0, canceladas: 0 });
    }
    return monthlyMap.get(ym);
  };

  const leadTimesAll = [];
  const leadTimesTI = [];
  const leadTimesTCC = [];

  const byNatureza = {
    aprovadas: { TI: 0, TCC: 0, NAO_INFORMADA: 0 },
    reprovadas: { TI: 0, TCC: 0, NAO_INFORMADA: 0 },
    canceladas: { TI: 0, TCC: 0, NAO_INFORMADA: 0 }
  };

  for (const row of aprovadasRows) {
    const ym = extractYearMonth(row.aprovada_em || row.criada_em);
    if (ym) ensureMonth(ym).aprovadas += 1;

    const natKey = row.natureza === 'TI' || row.natureza === 'TCC' ? row.natureza : 'NAO_INFORMADA';
    byNatureza.aprovadas[natKey] += 1;

    if (row.lead_time_hours !== null && row.lead_time_hours !== undefined && Number.isFinite(Number(row.lead_time_hours))) {
      const h = Number(row.lead_time_hours);
      leadTimesAll.push(h);
      if (row.natureza === 'TI') leadTimesTI.push(h);
      if (row.natureza === 'TCC') leadTimesTCC.push(h);
    }
  }

  const rejectedGradesValues = [];
  const gradeBuckets = [
    { label: '0,0 – 0,9', min: 0, max: 1, count: 0 },
    { label: '1,0 – 1,9', min: 1, max: 2, count: 0 },
    { label: '2,0 – 2,9', min: 2, max: 3, count: 0 },
    { label: '3,0 – 3,9', min: 3, max: 4.0001, count: 0 }
  ];

  for (const row of encerradasRows) {
    const ym = extractYearMonth(row.encerrada_em || row.criada_em);
    const natKey = row.natureza === 'TI' || row.natureza === 'TCC' ? row.natureza : 'NAO_INFORMADA';

    if (row.encerramento === 'REPROVADA') {
      if (ym) ensureMonth(ym).reprovadas += 1;
      byNatureza.reprovadas[natKey] += 1;

      if (row.nota !== null && row.nota !== undefined && Number.isFinite(Number(row.nota))) {
        const nota = Number(row.nota);
        rejectedGradesValues.push(nota);
        const bucket = gradeBuckets.find((b) => nota >= b.min && nota < b.max) || gradeBuckets[gradeBuckets.length - 1];
        if (bucket) bucket.count += 1;
      }
    } else {
      if (ym) ensureMonth(ym).canceladas += 1;
      byNatureza.canceladas[natKey] += 1;
    }
  }

  const sortedMonths = Array.from(monthlyMap.keys()).sort();
  const monthly = {
    months: sortedMonths,
    labels: sortedMonths.map(formatYearMonthLabel),
    aprovadas: sortedMonths.map((ym) => monthlyMap.get(ym).aprovadas),
    reprovadas: sortedMonths.map((ym) => monthlyMap.get(ym).reprovadas),
    canceladas: sortedMonths.map((ym) => monthlyMap.get(ym).canceladas)
  };

  let gradeAvg = null;
  let gradeMin = null;
  let gradeMax = null;
  if (rejectedGradesValues.length > 0) {
    const sum = rejectedGradesValues.reduce((a, b) => a + b, 0);
    gradeAvg = Math.round((sum / rejectedGradesValues.length) * 100) / 100;
    gradeMin = Math.min(...rejectedGradesValues);
    gradeMax = Math.max(...rejectedGradesValues);
  }

  const totalDemandas = resumo
    ? resumo.aguardandoAnalise + resumo.emAnalise + resumo.emDiligencia + resumo.aprovadas + resumo.recusadas + resumo.apagadas
    : aprovadasRows.length + encerradasRows.length;

  const avaliadas = resumo
    ? resumo.aprovadas + resumo.recusadas
    : aprovadasRows.length + encerradasRows.filter((r) => r.encerramento === 'REPROVADA').length;
  const aprovadasBase = resumo ? resumo.aprovadas : aprovadasRows.length;
  const taxaAprovacaoPct = avaliadas > 0 ? Math.round((aprovadasBase / avaliadas) * 1000) / 10 : null;

  return {
    totalDemandas,
    taxaAprovacaoPct,
    monthly,
    approvalLeadTime: {
      ...summarizeLeadTimes(leadTimesAll),
      byNatureza: {
        TI: summarizeLeadTimes(leadTimesTI),
        TCC: summarizeLeadTimes(leadTimesTCC)
      }
    },
    rejectedGrades: {
      count: rejectedGradesValues.length,
      avg: gradeAvg,
      min: gradeMin,
      max: gradeMax,
      buckets: gradeBuckets.map(({ label, count }) => ({ label, count }))
    },
    byNatureza
  };
}

function getSummaryHistory(limit = 60) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 60));
  const rows = db.prepare(`
    SELECT id, aguardando_analise, em_analise, em_diligencia, aprovadas, recusadas, apagadas, gerado_em, source_url, recorded_at
    FROM ema_summary_history
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit);

  return rows.reverse().map((row) => ({
    id: row.id,
    aguardandoAnalise: row.aguardando_analise,
    emAnalise: row.em_analise,
    emDiligencia: row.em_diligencia,
    aprovadas: row.aprovadas,
    recusadas: row.recusadas,
    apagadas: row.apagadas,
    geradoEm: row.gerado_em,
    sourceUrl: row.source_url,
    recordedAt: row.recorded_at
  }));
}

function listAprovadas(filters = {}) {
  const db = getDb();
  const conditions = [];
  const params = [];

  if (filters.natureza && ['TI', 'TCC'].includes(String(filters.natureza).toUpperCase())) {
    conditions.push('natureza = ?');
    params.push(String(filters.natureza).toUpperCase());
  }
  if (filters.search && String(filters.search).trim()) {
    conditions.push('(LOWER(nome) LIKE ? OR CAST(id AS TEXT) LIKE ?)');
    const q = `%${String(filters.search).trim().toLowerCase()}%`;
    params.push(q, q);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(1000, Number(filters.limit) || 200));

  const rows = db.prepare(`
    SELECT id, nome, natureza, criada_em, aprovada_em, lead_time_hours, synced_at
    FROM ema_aprovadas
    ${where}
    ORDER BY aprovada_em DESC, id DESC
    LIMIT ?
  `).all(...params, limit);

  return rows.map((r) => ({
    id: r.id,
    nome: r.nome,
    natureza: r.natureza,
    criadaEm: r.criada_em,
    aprovadaEm: r.aprovada_em,
    leadTimeHours: r.lead_time_hours,
    syncedAt: r.synced_at
  }));
}

function listEncerradas(filters = {}) {
  const db = getDb();
  const conditions = [];
  const params = [];

  if (filters.encerramento && ['REPROVADA', 'CANCELADA'].includes(String(filters.encerramento).toUpperCase())) {
    conditions.push('encerramento = ?');
    params.push(String(filters.encerramento).toUpperCase());
  }
  if (filters.natureza) {
    const nat = String(filters.natureza).toUpperCase();
    if (nat === 'TI' || nat === 'TCC') {
      conditions.push('natureza = ?');
      params.push(nat);
    } else if (nat === 'NULL' || nat === 'NAO_INFORMADA') {
      conditions.push('natureza IS NULL');
    }
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(1000, Number(filters.limit) || 200));

  const rows = db.prepare(`
    SELECT id, encerramento, natureza, nota, criada_em, encerrada_em, lead_time_hours, synced_at
    FROM ema_encerradas
    ${where}
    ORDER BY encerrada_em DESC, id DESC
    LIMIT ?
  `).all(...params, limit);

  return rows.map((r) => ({
    id: r.id,
    encerramento: r.encerramento,
    natureza: r.natureza,
    nota: r.nota,
    criadaEm: r.criada_em,
    encerradaEm: r.encerrada_em,
    leadTimeHours: r.lead_time_hours,
    syncedAt: r.synced_at
  }));
}

function getDashboardData(options = {}) {
  const db = getDb();
  const historyLimit = Number(options.historyLimit) || 60;
  const history = getSummaryHistory(historyLimit);
  const latestResumo = history.length > 0 ? history[history.length - 1] : null;

  const aprovadasRows = db.prepare(`
    SELECT id, nome, natureza, criada_em, aprovada_em, lead_time_hours, synced_at
    FROM ema_aprovadas
    ORDER BY aprovada_em DESC, id DESC
  `).all();

  const encerradasRows = db.prepare(`
    SELECT id, encerramento, natureza, nota, criada_em, encerrada_em, lead_time_hours, synced_at
    FROM ema_encerradas
    ORDER BY encerrada_em DESC, id DESC
  `).all();

  const totalHistoryRow = db.prepare('SELECT COUNT(*) AS total FROM ema_summary_history').get();
  const analytics = buildAnalytics(latestResumo, aprovadasRows, encerradasRows);
  const reprovadasStored = encerradasRows.filter((r) => r.encerramento === 'REPROVADA').length;
  const canceladasStored = encerradasRows.filter((r) => r.encerramento === 'CANCELADA').length;

  return {
    sourceUrl: env.EMA_API_URL,
    tokenConfigured: emaApiAdapter.isConfigured(),
    resumo: latestResumo
      ? {
          aguardandoAnalise: latestResumo.aguardandoAnalise,
          emAnalise: latestResumo.emAnalise,
          emDiligencia: latestResumo.emDiligencia,
          aprovadas: latestResumo.aprovadas,
          recusadas: latestResumo.recusadas,
          apagadas: latestResumo.apagadas,
          geradoEm: latestResumo.geradoEm,
          recordedAt: latestResumo.recordedAt
        }
      : {
          aguardandoAnalise: 0,
          emAnalise: 0,
          emDiligencia: 0,
          aprovadas: aprovadasRows.length,
          recusadas: reprovadasStored,
          apagadas: canceladasStored,
          geradoEm: null,
          recordedAt: null
        },
    hasData: Boolean(latestResumo || aprovadasRows.length > 0 || encerradasRows.length > 0),
    history,
    analytics,
    counts: {
      aprovadasStored: aprovadasRows.length,
      encerradasStored: encerradasRows.length,
      reprovadasStored,
      canceladasStored,
      historySnapshots: Number(totalHistoryRow?.total || 0)
    },
    sync: { ...lastSyncState }
  };
}

async function syncEma(options = {}) {
  const nowIso = new Date().toISOString();

  if (!emaApiAdapter.isConfigured(options)) {
    const msg = 'Token do EMA não configurado no servidor. Defina EMA_API_TOKEN (ou PAPAGAIO_TOKEN) no .env e reinicie o servidor.';
    lastSyncState = {
      ...lastSyncState,
      status: 'unconfigured',
      httpStatus: 0,
      retryAfterSec: null,
      latencyMs: 0,
      lastAttemptAt: nowIso,
      error: msg
    };
    return {
      ok: false,
      ...getDashboardData()
    };
  }

  try {
    const result = await emaApiAdapter.fetchAll(options);
    const saved = persistEmaSnapshot(
      {
        resumo: result.resumo,
        aprovadas: result.aprovadas,
        encerradas: result.encerradas
      },
      {
        provider: 'ema',
        sourceUrl: result.meta.baseUrl,
        resumoUrl: result.meta.resumoUrl,
        aprovadasUrl: result.meta.aprovadasUrl,
        encerradasUrl: result.meta.encerradasUrl,
        endpoint: `${result.meta.baseUrl}/{resumo,aprovadas,encerradas}`,
        syncStatus: 'success',
        httpStatus: 200,
        latencyMs: result.meta.latencyMs,
        pagesFetched: result.meta.pagesFetched,
        replaceSnapshot: true,
        details: `EMA sincronizado (${result.meta.pagesFetched} página(s)): ${result.aprovadas.length} aprovada(s) e ${result.encerradas.length} encerrada(s)`
      }
    );

    return {
      ok: true,
      recordsIngested: saved.totalRecords,
      ...getDashboardData()
    };
  } catch (err) {
    const httpStatus = Number(err.httpStatus || 0);
    let status = 'error';
    if (err.code === 'TOKEN_MISSING') status = 'unconfigured';
    else if (httpStatus === 401 || err.code === 'AUTH_ERROR') status = 'auth_error';
    else if (httpStatus === 429 || err.code === 'RATE_LIMITED') status = 'rate_limited';
    else if (httpStatus === 503 || err.code === 'SERVICE_UNAVAILABLE') status = 'service_unavailable';

    const errorMsg = err.upstreamMessage || err.message || 'Falha ao consultar API do EMA';
    lastSyncState = {
      ...lastSyncState,
      status,
      httpStatus,
      retryAfterSec: err.retryAfterSec ?? null,
      latencyMs: Number(err.latencyMs || 0),
      lastAttemptAt: nowIso,
      error: errorMsg
    };

    recordIngestionLog({
      provider: 'ema',
      domain: 'ema',
      endpoint: err.url || env.EMA_API_URL,
      status: 'error',
      records_ingested: 0,
      latency_ms: Number(err.latencyMs || 0),
      details: httpStatus ? `HTTP ${httpStatus}: ${errorMsg}` : errorMsg
    });

    return {
      ok: false,
      error: errorMsg,
      ...getDashboardData()
    };
  }
}

function unwrapList(value) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.content)) return value.content;
  return null;
}

/**
 * Ingestão direta de JSON no formato oficial das 3 portas do EMA (POST /api/ingest/ema).
 * Aceita { resumo?, aprovadas?, encerradas? } onde aprovadas/encerradas podem ser array ou { content: [...] }.
 */
function ingestManualEmaJson(payload) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, recordsIngested: 0 };
  }

  const resumo = payload.resumo && typeof payload.resumo === 'object'
    ? payload.resumo
    : (payload.aguardandoAnalise !== undefined && payload.aprovadas !== undefined ? payload : null);

  const aprovadas = unwrapList(payload.aprovadas);
  const encerradas = unwrapList(payload.encerradas);

  if (!resumo && !aprovadas && !encerradas) {
    return { ok: false, recordsIngested: 0 };
  }

  const saved = persistEmaSnapshot(
    { resumo, aprovadas, encerradas },
    {
      provider: 'manual-json',
      sourceUrl: env.EMA_API_URL,
      endpoint: 'POST /api/ingest/ema',
      syncStatus: 'manual_ingest',
      httpStatus: 200,
      latencyMs: 1,
      replaceSnapshot: Boolean(payload.replaceSnapshot),
      details: `Ingestão manual JSON EMA: ${resumo ? '1 resumo, ' : ''}${aprovadas ? `${aprovadas.length} aprovada(s), ` : ''}${encerradas ? `${encerradas.length} encerrada(s)` : ''}`.replace(/,\s*$/, '')
    }
  );

  return {
    ok: saved.totalRecords > 0,
    recordsIngested: saved.totalRecords,
    ...getDashboardData()
  };
}

module.exports = {
  syncEma,
  getDashboardData,
  getSummaryHistory,
  listAprovadas,
  listEncerradas,
  ingestManualEmaJson,
  persistEmaSnapshot
};
