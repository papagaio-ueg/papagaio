const env = require('../config/env');
const { getDb } = require('../db/database');
const sabiaApiAdapter = require('../adapters/sabiaApiAdapter');
const { recordIngestionLog } = require('./ingestionService');

let lastSyncState = {
  status: env.SABIA_PAPAGAIO_TOKEN ? 'idle' : 'unconfigured',
  stale: false,
  httpStatus: null,
  latencyMs: 0,
  attempts: 0,
  lastAttemptAt: null,
  lastSuccessAt: null,
  lastErrorAt: null,
  error: null,
  deduplicatedLastRun: false
};

function toNonNegInt(val) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

function normalizePeriodo(obj = {}) {
  return {
    logins: toNonNegInt(obj.logins),
    usuarios_com_login: toNonNegInt(obj.usuarios_com_login),
    versoes_criadas: toNonNegInt(obj.versoes_criadas),
    downloads_preparados: toNonNegInt(obj.downloads_preparados),
    importacoes_concluidas: toNonNegInt(obj.importacoes_concluidas),
    vinculos_criados: toNonNegInt(obj.vinculos_criados)
  };
}

function normalizeMetricasPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!raw.coletado_em || !raw.totais || !raw.http || !raw.armazenamento) {
    return null;
  }

  const modoRaw = String(raw.armazenamento.modo || 'banco').toLowerCase();
  const modo = ['banco', 'local', 's3'].includes(modoRaw) ? modoRaw : modoRaw;

  const operacoesR2 = raw.armazenamento.operacoes_r2 && typeof raw.armazenamento.operacoes_r2 === 'object'
    ? {
        mes: String(raw.armazenamento.operacoes_r2.mes || ''),
        a: toNonNegInt(raw.armazenamento.operacoes_r2.a),
        b: toNonNegInt(raw.armazenamento.operacoes_r2.b),
        limite_a: toNonNegInt(raw.armazenamento.operacoes_r2.limite_a),
        limite_b: toNonNegInt(raw.armazenamento.operacoes_r2.limite_b)
      }
    : null;

  return {
    aplicacao: String(raw.aplicacao || 'Sabiá').trim() || 'Sabiá',
    versao: String(raw.versao || '1.0.0').trim(),
    contrato: String(raw.contrato || '1.0.0').trim(),
    coletado_em: String(raw.coletado_em).trim(),
    primeiro_evento_uso_em: raw.primeiro_evento_uso_em ? String(raw.primeiro_evento_uso_em) : null,
    totais: {
      usuarios_cadastrados: toNonNegInt(raw.totais.usuarios_cadastrados),
      contas_habilitadas: toNonNegInt(raw.totais.contas_habilitadas),
      usuarios_com_sessao: toNonNegInt(raw.totais.usuarios_com_sessao),
      itens_ativos: toNonNegInt(raw.totais.itens_ativos),
      itens_arquivados: toNonNegInt(raw.totais.itens_arquivados),
      versoes: toNonNegInt(raw.totais.versoes),
      projetos_habilitados: toNonNegInt(raw.totais.projetos_habilitados),
      vinculos: toNonNegInt(raw.totais.vinculos)
    },
    importacoes: {
      total: toNonNegInt(raw.importacoes?.total),
      pendentes: toNonNegInt(raw.importacoes?.pendentes),
      processando: toNonNegInt(raw.importacoes?.processando),
      concluidas: toNonNegInt(raw.importacoes?.concluidas),
      recusadas: toNonNegInt(raw.importacoes?.recusadas),
      falhas_temporarias: toNonNegInt(raw.importacoes?.falhas_temporarias)
    },
    ultimas_24h: normalizePeriodo(raw.ultimas_24h),
    ultimos_30d: normalizePeriodo(raw.ultimos_30d),
    armazenamento: {
      modo,
      usado: toNonNegInt(raw.armazenamento.usado),
      limite: toNonNegInt(raw.armazenamento.limite),
      reservado: toNonNegInt(raw.armazenamento.reservado),
      legado: toNonNegInt(raw.armazenamento.legado),
      objetos: {
        unicos: toNonNegInt(raw.armazenamento.objetos?.unicos),
        gzip: toNonNegInt(raw.armazenamento.objetos?.gzip),
        zstd: toNonNegInt(raw.armazenamento.objetos?.zstd),
        bytes_duplicados_evitados: toNonNegInt(raw.armazenamento.objetos?.bytes_duplicados_evitados)
      },
      ...(operacoesR2 ? { operacoes_r2: operacoesR2 } : {})
    },
    http: {
      inicio_processo: String(raw.http.inicio_processo || raw.coletado_em),
      uptime_segundos: toNonNegInt(raw.http.uptime_segundos),
      requisicoes_total: toNonNegInt(raw.http.requisicoes_total),
      respostas_2xx: toNonNegInt(raw.http.respostas_2xx),
      respostas_3xx: toNonNegInt(raw.http.respostas_3xx),
      respostas_4xx: toNonNegInt(raw.http.respostas_4xx),
      respostas_5xx: toNonNegInt(raw.http.respostas_5xx),
      respostas_outros: toNonNegInt(raw.http.respostas_outros),
      tempo_total_milissegundos: toNonNegInt(raw.http.tempo_total_milissegundos)
    }
  };
}

function recordHealthCheck(entry) {
  const db = getDb();
  const checkedAt = entry.checkedAt || new Date().toISOString();
  db.prepare(`
    INSERT INTO sabia_health_checks
      (aplicacao, saude_status, saude_http_status, saude_latency_ms, versao, revisao, versao_http_status, versao_latency_ms, metricas_http_status, metricas_latency_ms, error_message, source_url, checked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.aplicacao || 'Sabiá',
    entry.saudeStatus || 'indisponivel',
    Number(entry.saudeHttpStatus) || 0,
    Math.round(Number(entry.saudeLatencyMs) || 0),
    entry.versao || null,
    entry.revisao || null,
    Number(entry.versaoHttpStatus) || 0,
    Math.round(Number(entry.versaoLatencyMs) || 0),
    entry.metricasHttpStatus != null ? Number(entry.metricasHttpStatus) : null,
    entry.metricasLatencyMs != null ? Math.round(Number(entry.metricasLatencyMs)) : null,
    entry.errorMessage || null,
    entry.sourceUrl || env.SABIA_API_URL,
    checkedAt
  );
  return checkedAt;
}

/**
 * Armazena snapshot deduplicado por (aplicacao, coletado_em).
 * Conforme regra 3 do contrato: nunca duplica a mesma coleta em cache.
 */
function persistMetricsSnapshot(rawPayload, meta = {}) {
  const normalized = normalizeMetricasPayload(rawPayload);
  if (!normalized) {
    return { ok: false, inserted: false, deduplicated: false };
  }

  const db = getDb();
  const nowIso = new Date().toISOString();
  const revisao = meta.revisao || null;
  const sourceUrl = meta.sourceUrl || `${env.SABIA_API_URL}/api/v1/papagaio/metricas`;
  const papagaioLatencyMs = Math.round(Number(meta.latencyMs) || 0);

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO sabia_metrics_snapshots
      (aplicacao, versao, revisao, contrato, coletado_em, primeiro_evento_uso_em,
       http_inicio_processo, http_uptime_segundos, http_requisicoes_total,
       http_respostas_2xx, http_respostas_3xx, http_respostas_4xx, http_respostas_5xx, http_respostas_outros,
       http_tempo_total_ms, armazenamento_modo, armazenamento_usado, armazenamento_limite,
       papagaio_latency_ms, payload_json, source_url, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const info = stmt.run(
    normalized.aplicacao,
    normalized.versao,
    revisao,
    normalized.contrato,
    normalized.coletado_em,
    normalized.primeiro_evento_uso_em,
    normalized.http.inicio_processo,
    normalized.http.uptime_segundos,
    normalized.http.requisicoes_total,
    normalized.http.respostas_2xx,
    normalized.http.respostas_3xx,
    normalized.http.respostas_4xx,
    normalized.http.respostas_5xx,
    normalized.http.respostas_outros,
    normalized.http.tempo_total_milissegundos,
    normalized.armazenamento.modo,
    normalized.armazenamento.usado,
    normalized.armazenamento.limite,
    papagaioLatencyMs,
    JSON.stringify(normalized),
    sourceUrl,
    nowIso
  );

  const inserted = Number(info.changes || 0) > 0;
  const deduplicated = !inserted;

  // Atualiza revisão no registro existente caso a coleta em cache já exista mas ainda não tivesse revisão
  if (deduplicated && revisao) {
    db.prepare(`
      UPDATE sabia_metrics_snapshots
      SET revisao = COALESCE(revisao, ?)
      WHERE aplicacao = ? AND coletado_em = ?
    `).run(revisao, normalized.aplicacao, normalized.coletado_em);
  }

  recordIngestionLog({
    provider: meta.provider || 'sabia',
    domain: 'sabia',
    endpoint: meta.endpoint || sourceUrl,
    status: 'success',
    records_ingested: inserted ? 1 : 0,
    latency_ms: papagaioLatencyMs,
    details: deduplicated
      ? `Coleta em cache já registrada (coletado_em=${normalized.coletado_em}) — deduplicado sem duplicar snapshot`
      : `Snapshot Sabiá v${normalized.versao} salvo (coletado_em=${normalized.coletado_em})`
  });

  lastSyncState = {
    status: meta.syncStatus || 'success',
    stale: false,
    httpStatus: meta.httpStatus ?? 200,
    latencyMs: papagaioLatencyMs,
    attempts: meta.attempts || 1,
    lastAttemptAt: nowIso,
    lastSuccessAt: nowIso,
    lastErrorAt: lastSyncState.lastErrorAt,
    error: null,
    deduplicatedLastRun: deduplicated
  };

  return {
    ok: true,
    inserted,
    deduplicated,
    snapshot: normalized
  };
}

/**
 * Calcula séries temporais respeitando estritamente a Regra 5 do contrato:
 * - Nunca soma janelas móveis 24h/30d entre snapshots.
 * - Detecta reinício da JVM via mudança de http.inicio_processo e inicia nova série.
 * - Calcula processamento interno médio apenas entre coletas consecutivas da MESMA JVM
 *   quando delta(requisicoes_total) > 0.
 */
function buildAnalyticsFromHistory(snapshotRows, healthRows) {
  const chronological = [...snapshotRows].reverse();
  const jvmSeries = [];
  let jvmRestartCount = 0;
  let lastDeltaAvgMs = null;
  let lastDeltaRequests = null;
  let currentProcessStart = null;

  for (let i = 0; i < chronological.length; i += 1) {
    const curr = chronological[i];
    const prev = i > 0 ? chronological[i - 1] : null;
    const sameJvm = prev && prev.http_inicio_processo === curr.http_inicio_processo;
    const jvmRestarted = Boolean(prev && !sameJvm);

    if (jvmRestarted) jvmRestartCount += 1;
    currentProcessStart = curr.http_inicio_processo;

    let deltaRequests = null;
    let deltaTimeMs = null;
    let avgProcessingMs = null;

    if (sameJvm) {
      const dReq = Number(curr.http_requisicoes_total) - Number(prev.http_requisicoes_total);
      const dTime = Number(curr.http_tempo_total_ms) - Number(prev.http_tempo_total_ms);
      if (dReq > 0 && dTime >= 0) {
        deltaRequests = dReq;
        deltaTimeMs = dTime;
        avgProcessingMs = Math.round((dTime / dReq) * 100) / 100;
        lastDeltaAvgMs = avgProcessingMs;
        lastDeltaRequests = deltaRequests;
      } else if (dReq === 0) {
        deltaRequests = 0;
        deltaTimeMs = 0;
      }
    }

    jvmSeries.push({
      coletadoEm: curr.coletado_em,
      inicioProcesso: curr.http_inicio_processo,
      uptimeSegundos: curr.http_uptime_segundos,
      requisicoesTotal: curr.http_requisicoes_total,
      deltaRequests,
      deltaTimeMs,
      avgProcessingMs,
      papagaioLatencyMs: curr.papagaio_latency_ms,
      armazenamentoUsado: curr.armazenamento_usado,
      jvmRestarted
    });
  }

  const latest = chronological.length > 0 ? chronological[chronological.length - 1] : null;
  const cumulativeJvmAvgMs = latest && latest.http_requisicoes_total > 0
    ? Math.round((latest.http_tempo_total_ms / latest.http_requisicoes_total) * 100) / 100
    : null;

  const latencyHistory = [...healthRows].reverse().map((h) => ({
    checkedAt: h.checked_at,
    saudeStatus: h.saude_status,
    saudeHttpStatus: h.saude_http_status,
    saudeLatencyMs: h.saude_latency_ms,
    versaoLatencyMs: h.versao_latency_ms,
    metricasHttpStatus: h.metricas_http_status,
    metricasLatencyMs: h.metricas_latency_ms,
    versao: h.versao,
    revisao: h.revisao,
    errorMessage: h.error_message
  }));

  const validSaudeLatencies = latencyHistory
    .filter((h) => h.saudeHttpStatus === 200 && h.saudeLatencyMs >= 0)
    .map((h) => h.saudeLatencyMs);
  const avgPapagaioSaudeLatencyMs = validSaudeLatencies.length > 0
    ? Math.round(validSaudeLatencies.reduce((a, b) => a + b, 0) / validSaudeLatencies.length)
    : null;

  return {
    jvmRestartCount,
    currentProcessStart,
    lastIntervalAvgProcessingMs: lastDeltaAvgMs,
    lastIntervalDeltaRequests: lastDeltaRequests,
    cumulativeJvmAvgMs,
    avgPapagaioSaudeLatencyMs,
    jvmSeries,
    latencyHistory
  };
}

function getHealthHistory(limit = 40) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 40));
  return db.prepare(`
    SELECT id, aplicacao, saude_status, saude_http_status, saude_latency_ms,
           versao, revisao, versao_http_status, versao_latency_ms,
           metricas_http_status, metricas_latency_ms, error_message, source_url, checked_at
    FROM sabia_health_checks
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit);
}

function getMetricsHistory(limit = 60) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(300, Number(limit) || 60));
  const rows = db.prepare(`
    SELECT id, aplicacao, versao, revisao, contrato, coletado_em, primeiro_evento_uso_em,
           http_inicio_processo, http_uptime_segundos, http_requisicoes_total,
           http_respostas_2xx, http_respostas_3xx, http_respostas_4xx, http_respostas_5xx, http_respostas_outros,
           http_tempo_total_ms, armazenamento_modo, armazenamento_usado, armazenamento_limite,
           papagaio_latency_ms, payload_json, source_url, recorded_at
    FROM sabia_metrics_snapshots
    ORDER BY coletado_em DESC, id DESC
    LIMIT ?
  `).all(safeLimit);

  return rows;
}

function getDashboardData(options = {}) {
  const db = getDb();
  const historyLimit = Number(options.historyLimit) || 60;
  const healthLimit = Number(options.healthLimit) || 40;

  const snapshotRows = getMetricsHistory(historyLimit);
  const healthRows = getHealthHistory(healthLimit);
  const totalSnapshotsRow = db.prepare('SELECT COUNT(*) AS total FROM sabia_metrics_snapshots').get();
  const totalChecksRow = db.prepare('SELECT COUNT(*) AS total FROM sabia_health_checks').get();

  const latestSnapshotRow = snapshotRows[0] || null;
  let latestMetrics = null;
  if (latestSnapshotRow && latestSnapshotRow.payload_json) {
    try {
      latestMetrics = JSON.parse(latestSnapshotRow.payload_json);
    } catch (_err) {
      latestMetrics = null;
    }
  }

  const latestHealthRow = healthRows[0] || null;
  const analytics = buildAnalyticsFromHistory(snapshotRows, healthRows);

  return {
    sourceUrl: env.SABIA_API_URL,
    swaggerUrl: `${env.SABIA_API_URL}/swagger-ui/index.html`,
    openApiUrl: `${env.SABIA_API_URL}/v3/api-docs`,
    tokenConfigured: sabiaApiAdapter.isConfigured(),
    hasMetrics: Boolean(latestMetrics),
    health: latestHealthRow
      ? {
          aplicacao: latestHealthRow.aplicacao,
          status: latestHealthRow.saude_status,
          httpStatus: latestHealthRow.saude_http_status,
          latencyMs: latestHealthRow.saude_latency_ms,
          versao: latestHealthRow.versao,
          revisao: latestHealthRow.revisao,
          versaoHttpStatus: latestHealthRow.versao_http_status,
          versaoLatencyMs: latestHealthRow.versao_latency_ms,
          metricasHttpStatus: latestHealthRow.metricas_http_status,
          metricasLatencyMs: latestHealthRow.metricas_latency_ms,
          errorMessage: latestHealthRow.error_message,
          checkedAt: latestHealthRow.checked_at
        }
      : {
          aplicacao: 'Sabiá',
          status: 'desconhecido',
          httpStatus: 0,
          latencyMs: 0,
          versao: latestMetrics?.versao || null,
          revisao: latestSnapshotRow?.revisao || null,
          versaoHttpStatus: 0,
          versaoLatencyMs: 0,
          metricasHttpStatus: null,
          metricasLatencyMs: null,
          errorMessage: null,
          checkedAt: null
        },
    metrics: latestMetrics,
    metricsMeta: latestSnapshotRow
      ? {
          coletadoEm: latestSnapshotRow.coletado_em,
          recordedAt: latestSnapshotRow.recorded_at,
          revisao: latestSnapshotRow.revisao,
          papagaioLatencyMs: latestSnapshotRow.papagaio_latency_ms
        }
      : null,
    analytics,
    counts: {
      snapshotsStored: Number(totalSnapshotsRow?.total || 0),
      healthChecksStored: Number(totalChecksRow?.total || 0)
    },
    sync: { ...lastSyncState }
  };
}

/**
 * Executa coleta do Sabiá:
 * 1. Consulta saúde (/api/v1/saude) e versão (/api/v1/versao) — endpoints públicos sem credencial.
 * 2. Consulta métricas (/api/v1/papagaio/metricas) com Bearer token exclusivo do servidor.
 * 3. Em 401/503/erro de rede, NUNCA zera os dados anteriores: preserva o último snapshot válido e sinaliza stale=true.
 */
async function syncSabia(options = {}) {
  const nowIso = new Date().toISOString();
  const baseUrl = sabiaApiAdapter.getBaseUrl(options);

  let saudeStatus = 'indisponivel';
  let saudeHttpStatus = 0;
  let saudeLatencyMs = 0;
  let versao = null;
  let revisao = null;
  let aplicacao = 'Sabiá';
  let versaoHttpStatus = 0;
  let versaoLatencyMs = 0;
  let healthError = null;

  // 1. Saúde e Versão (públicas, sem credencial)
  const [saudeRes, versaoRes] = await Promise.allSettled([
    sabiaApiAdapter.fetchSaude(options),
    sabiaApiAdapter.fetchVersao(options)
  ]);

  if (saudeRes.status === 'fulfilled') {
    saudeHttpStatus = saudeRes.value.status;
    saudeLatencyMs = saudeRes.value.latencyMs;
    saudeStatus = saudeRes.value.data?.status === 'ok' ? 'ok' : String(saudeRes.value.data?.status || 'ok');
  } else {
    saudeHttpStatus = Number(saudeRes.reason?.httpStatus || 0);
    saudeLatencyMs = Number(saudeRes.reason?.latencyMs || 0);
    saudeStatus = 'indisponivel';
    healthError = saudeRes.reason?.upstreamMessage || saudeRes.reason?.message || 'Falha ao consultar /api/v1/saude';
  }

  if (versaoRes.status === 'fulfilled') {
    versaoHttpStatus = versaoRes.value.status;
    versaoLatencyMs = versaoRes.value.latencyMs;
    aplicacao = String(versaoRes.value.data?.aplicacao || 'Sabiá');
    versao = versaoRes.value.data?.versao ? String(versaoRes.value.data.versao) : null;
    revisao = versaoRes.value.data?.revisao ? String(versaoRes.value.data.revisao) : null;
  } else {
    versaoHttpStatus = Number(versaoRes.reason?.httpStatus || 0);
    versaoLatencyMs = Number(versaoRes.reason?.latencyMs || 0);
  }

  // 2. Métricas (Bearer token exclusivo no servidor)
  const includeMetrics = options.healthOnly !== true;
  if (!includeMetrics) {
    recordHealthCheck({
      aplicacao,
      saudeStatus,
      saudeHttpStatus,
      saudeLatencyMs,
      versao,
      revisao,
      versaoHttpStatus,
      versaoLatencyMs,
      errorMessage: healthError,
      sourceUrl: baseUrl,
      checkedAt: nowIso
    });
    return {
      ok: saudeStatus === 'ok',
      ...getDashboardData()
    };
  }

  if (!sabiaApiAdapter.isConfigured(options)) {
    const msg = 'Token do Sabiá não configurado no servidor. Defina SABIA_PAPAGAIO_TOKEN no .env e reinicie o servidor.';
    recordHealthCheck({
      aplicacao,
      saudeStatus,
      saudeHttpStatus,
      saudeLatencyMs,
      versao,
      revisao,
      versaoHttpStatus,
      versaoLatencyMs,
      metricasHttpStatus: null,
      metricasLatencyMs: null,
      errorMessage: healthError || msg,
      sourceUrl: baseUrl,
      checkedAt: nowIso
    });

    const hasPrevious = getMetricsHistory(1).length > 0;
    lastSyncState = {
      ...lastSyncState,
      status: 'unconfigured',
      stale: hasPrevious,
      httpStatus: 0,
      latencyMs: saudeLatencyMs,
      attempts: 0,
      lastAttemptAt: nowIso,
      lastErrorAt: nowIso,
      error: msg,
      deduplicatedLastRun: false
    };

    return {
      ok: false,
      healthOk: saudeStatus === 'ok',
      error: msg,
      ...getDashboardData()
    };
  }

  try {
    const metricsRes = await sabiaApiAdapter.fetchMetricas(options);
    const saved = persistMetricsSnapshot(metricsRes.data, {
      provider: 'sabia',
      sourceUrl: metricsRes.url,
      endpoint: metricsRes.url,
      syncStatus: 'success',
      httpStatus: metricsRes.status,
      latencyMs: metricsRes.latencyMs,
      attempts: metricsRes.attempts,
      revisao
    });

    if (!saved.ok) {
      throw new Error('Payload retornado por /api/v1/papagaio/metricas não segue o contrato 1.0.0 do Sabiá.');
    }

    recordHealthCheck({
      aplicacao: saved.snapshot.aplicacao || aplicacao,
      saudeStatus,
      saudeHttpStatus,
      saudeLatencyMs,
      versao: versao || saved.snapshot.versao,
      revisao,
      versaoHttpStatus,
      versaoLatencyMs,
      metricasHttpStatus: metricsRes.status,
      metricasLatencyMs: metricsRes.latencyMs,
      errorMessage: healthError,
      sourceUrl: baseUrl,
      checkedAt: nowIso
    });

    return {
      ok: true,
      inserted: saved.inserted,
      deduplicated: saved.deduplicated,
      ...getDashboardData()
    };
  } catch (err) {
    const httpStatus = Number(err.httpStatus || 0);
    let status = 'error';
    if (err.code === 'TOKEN_MISSING') status = 'unconfigured';
    else if (httpStatus === 401 || err.code === 'AUTH_ERROR') status = 'auth_error';
    else if (httpStatus === 503 || err.code === 'SERVICE_UNAVAILABLE') status = 'service_unavailable';

    const errorMsg = err.upstreamMessage || err.message || 'Falha ao coletar métricas do Sabiá';

    recordHealthCheck({
      aplicacao,
      saudeStatus,
      saudeHttpStatus,
      saudeLatencyMs,
      versao,
      revisao,
      versaoHttpStatus,
      versaoLatencyMs,
      metricasHttpStatus: httpStatus || null,
      metricasLatencyMs: Number(err.latencyMs || 0),
      errorMessage: errorMsg,
      sourceUrl: baseUrl,
      checkedAt: nowIso
    });

    // Regra 8: preservar última coleta válida, sinalizando erro, stale=true e horário
    lastSyncState = {
      ...lastSyncState,
      status,
      stale: true,
      httpStatus,
      latencyMs: Number(err.latencyMs || 0),
      attempts: Number(err.attempts || 1),
      lastAttemptAt: nowIso,
      lastErrorAt: nowIso,
      error: errorMsg,
      deduplicatedLastRun: false
    };

    recordIngestionLog({
      provider: 'sabia',
      domain: 'sabia',
      endpoint: err.url || `${baseUrl}/api/v1/papagaio/metricas`,
      status: 'error',
      records_ingested: 0,
      latency_ms: Number(err.latencyMs || 0),
      details: httpStatus ? `HTTP ${httpStatus}: ${errorMsg}` : errorMsg
    });

    return {
      ok: false,
      healthOk: saudeStatus === 'ok',
      error: errorMsg,
      ...getDashboardData()
    };
  }
}

/**
 * Ingestão manual JSON no formato oficial do contrato 1.0.0 do Sabiá (POST /api/ingest/sabia).
 * Preserva deduplicação por (aplicacao, coletado_em).
 */
function ingestManualSabiaJson(payload) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, recordsIngested: 0 };
  }

  const metricasObj = payload.metricas && typeof payload.metricas === 'object' ? payload.metricas : payload;
  const revisao = payload.revisao ? String(payload.revisao) : null;

  const saved = persistMetricsSnapshot(metricasObj, {
    provider: 'manual-json',
    sourceUrl: `${env.SABIA_API_URL}/api/v1/papagaio/metricas`,
    endpoint: 'POST /api/ingest/sabia',
    syncStatus: 'manual_ingest',
    httpStatus: 200,
    latencyMs: 1,
    attempts: 1,
    revisao
  });

  if (!saved.ok) {
    return { ok: false, recordsIngested: 0 };
  }

  return {
    ok: true,
    inserted: saved.inserted,
    deduplicated: saved.deduplicated,
    recordsIngested: saved.inserted ? 1 : 0,
    ...getDashboardData()
  };
}

module.exports = {
  syncSabia,
  getDashboardData,
  getMetricsHistory,
  getHealthHistory,
  ingestManualSabiaJson,
  persistMetricsSnapshot
};
