const env = require('../config/env');

/**
 * Adapter oficial para integração futura com as APIs do Ecossistema Gaio (UEG).
 *
 * Para ativar quando as APIs do Gaio estiverem disponíveis:
 *   1. Configure no .env:
 *        DATA_PROVIDER=gaio
 *        GAIO_API_URL=https://sua-api-gaio.ueg.br/v1
 *        GAIO_API_TOKEN=seu-token-aqui
 *   2. Ajuste abaixo apenas o mapeamento dos campos retornados pelo JSON do Gaio
 *      para o contrato normalizado do PAPAGaio (samples e tasks).
 *
 * Nenhuma rota, banco SQLite ou arquivo do Frontend precisará ser alterado!
 */
async function gaioFetch(pathOrUrl, options = {}) {
  const isAbsolute = /^https?:\/\//i.test(pathOrUrl);
  const url = isAbsolute ? pathOrUrl : `${env.GAIO_API_URL.replace(/\/$/, '')}${pathOrUrl}`;
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.GAIO_TIMEOUT_MS);

  try {
    const headers = {
      'Accept': 'application/json'
    };

    const bearerToken = (options.bearerToken || env.GAIO_API_TOKEN || '').trim();
    if (bearerToken) {
      headers['Authorization'] = bearerToken.startsWith('Bearer ')
        ? bearerToken
        : `Bearer ${bearerToken}`;
    }

    const sessionCookie = (options.sessionCookie || env.GAIO_SESSION_COOKIE || '').trim();
    if (sessionCookie) {
      headers['Cookie'] = sessionCookie.includes('=')
        ? sessionCookie
        : `SESSION=${sessionCookie}`;
    }

    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text();

    let parsed = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch (_err) {
      parsed = null;
    }

    if (!res.ok) {
      const errMsg = (parsed && (parsed.error || parsed.message)) || rawText || `HTTP ${res.status}`;
      const error = new Error(`Gaio API HTTP ${res.status} em ${url}: ${errMsg}`);
      error.httpStatus = res.status;
      error.latencyMs = latencyMs;
      error.url = url;
      error.upstreamMessage = String(errMsg).trim();
      throw error;
    }

    return { data: parsed, latencyMs, url, status: res.status };
  } catch (err) {
    if (err.httpStatus) throw err;
    const error = new Error(err.name === 'AbortError' ? `Timeout ao acessar ${url}` : err.message);
    error.httpStatus = 0;
    error.latencyMs = Date.now() - start;
    error.url = url;
    error.upstreamMessage = error.message;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

const gaioApiAdapter = {
  name: 'gaio',
  description: 'Adapter oficial das APIs do Ecossistema Gaio (UEG)',

  async fetchDanielTabUsers(options = {}) {
    const targetUrl = options.url || env.GAIO_USERS_API_URL;
    const { data, latencyMs, url, status } = await gaioFetch(targetUrl, options);

    const rawList = Array.isArray(data)
      ? data
      : (data && (data.users || data.items || data.content || data.data)) || [];

    return {
      users: Array.isArray(rawList) ? rawList : [],
      latencyMs,
      url,
      status
    };
  },

  async fetchTelemetrySnapshot() {
    const nowIso = new Date().toISOString();
    // TODO: ajustar endpoint conforme documentação final da API do Gaio
    const { data, latencyMs, url } = await gaioFetch('/telemetry/current');

    const rawList = Array.isArray(data) ? data : (data.services || data.items || []);
    const samples = rawList.map((item) => ({
      app_id: item.app_id || item.serviceId || 'api',
      cpu_pct: Number(item.cpu_pct ?? item.cpu ?? 0),
      ram_gb: Number(item.ram_gb ?? item.memoryGb ?? 0),
      users_count: Number(item.users_count ?? item.activeUsers ?? 0),
      requests_per_sec: Number(item.requests_per_sec ?? item.rps ?? 0),
      uptime_pct: Number(item.uptime_pct ?? item.uptime ?? 99.9),
      latency_ms: Number(item.latency_ms ?? latencyMs),
      temperature_c: Number(item.temperature_c ?? 42),
      source: 'gaio-api',
      recorded_at: item.recorded_at || nowIso,
      app_status: item.status || 'online'
    }));

    return {
      samples,
      logs: [{
        provider: 'gaio',
        domain: 'telemetry',
        endpoint: url,
        status: 'success',
        records_ingested: samples.length,
        latency_ms: latencyMs,
        details: `Recebidos ${samples.length} registros de telemetria da API do Gaio`
      }],
      externalMeta: { provider: 'gaio' }
    };
  },

  async fetchKanbanTasks() {
    const nowIso = new Date().toISOString();
    // TODO: ajustar endpoint conforme documentação final da API do Gaio
    const { data, latencyMs, url } = await gaioFetch('/kanban/tasks');

    const rawList = Array.isArray(data) ? data : (data.tasks || data.items || []);
    const tasks = rawList.map((item, idx) => ({
      external_id: String(item.external_id || item.id || `gaio-${idx + 1}`),
      title: String(item.title || item.name || 'Tarefa Gaio'),
      status: ['todo', 'doing', 'done'].includes(item.status) ? item.status : 'todo',
      tag: String(item.tag || item.discipline || 'Backend'),
      assignee: item.assignee || null,
      due_date: item.due_date || item.dueDate || null,
      completed_on_time: item.completed_on_time ?? null,
      priority: item.priority || 'normal',
      week_label: item.week_label || 'Semana 4 (Atual)',
      source: 'gaio-api',
      updated_at: nowIso
    }));

    return {
      tasks,
      log: {
        provider: 'gaio',
        domain: 'kanban',
        endpoint: url,
        status: 'success',
        records_ingested: tasks.length,
        latency_ms: latencyMs,
        details: `Recebidas ${tasks.length} tarefas do Kanban da API do Gaio`
      }
    };
  }
};

module.exports = gaioApiAdapter;
