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

    const gaioKey = (options.gaioKey || '').trim();
    if (gaioKey) {
      headers['X-GAIO-KEY'] = gaioKey;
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

function stripAccents(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function mapGaioStatus(rawStatus, progress = 0) {
  const s = stripAccents(rawStatus).toLowerCase().trim();
  if (s.includes('conclu') || s.includes('finaliz') || s.includes('done') || s.includes('entreg')) {
    return 'done';
  }
  if (
    s.includes('progres') ||
    s.includes('revis') ||
    s.includes('andament') ||
    s.includes('fazend') ||
    s.includes('doing') ||
    s.includes('analis') ||
    s.includes('test')
  ) {
    return 'doing';
  }
  if (
    s.includes('espera') ||
    s.includes('fazer') ||
    s.includes('pendent') ||
    s.includes('backlog') ||
    s.includes('todo') ||
    s.includes('abert') ||
    s.includes('nov')
  ) {
    return 'todo';
  }
  const prog = Number(progress) || 0;
  if (prog >= 100) return 'done';
  if (prog > 0) return 'doing';
  return 'todo';
}

function mapGaioPriority(prioridade) {
  if (typeof prioridade === 'string') {
    const p = stripAccents(prioridade).toLowerCase().trim();
    if (p === 'urgent' || p === 'urgente' || p === 'critica') return { priority: 'urgent', priorityNum: 1 };
    if (p === 'high' || p === 'alta') return { priority: 'high', priorityNum: 2 };
    if (p === 'low' || p === 'baixa') return { priority: 'low', priorityNum: 4 };
    if (p === 'normal' || p === 'media') return { priority: 'normal', priorityNum: 3 };
  }
  const num = Number(prioridade);
  if (!Number.isFinite(num)) return { priority: 'normal', priorityNum: 3 };
  if (num <= 1) return { priority: 'urgent', priorityNum: num };
  if (num === 2) return { priority: 'high', priorityNum: num };
  if (num === 3) return { priority: 'normal', priorityNum: num };
  return { priority: 'low', priorityNum: num };
}

function normalizeBridgeTask(item, nowIso, idx = 0, source = 'gaio-bridge') {
  const rawId = item.id != null ? item.id : (item.external_id || `idx-${idx + 1}`);
  const rawStatus = String(item.status || 'Em Espera').trim();
  const progress = Math.max(0, Math.min(100, Math.round(Number(item.progresso ?? item.progress ?? 0))));
  const status = mapGaioStatus(rawStatus, progress);
  const projectName = String(item.projectName || item.project_name || item.tag || 'Projeto Gaio').trim() || 'Projeto Gaio';
  const projectId = Number.isFinite(Number(item.projectId ?? item.project_id))
    ? Number(item.projectId ?? item.project_id)
    : null;
  const { priority, priorityNum } = mapGaioPriority(item.prioridade ?? item.priority);

  return {
    external_id: String(item.external_id || `gaio-task-${rawId}`),
    title: String(item.titulo || item.title || item.name || `Tarefa #${rawId}`).trim(),
    status,
    raw_status: rawStatus,
    description: item.descricao != null ? String(item.descricao) : (item.description != null ? String(item.description) : ''),
    progress,
    priority_num: priorityNum,
    valor: Number(item.valor) || 0,
    custo: Number(item.custo) || 0,
    complexity: item.complexidade != null && String(item.complexidade).trim() !== ''
      ? String(item.complexidade).trim()
      : (item.complexity || null),
    estimated_time: item.tempoEstimado != null && String(item.tempoEstimado).trim() !== ''
      ? String(item.tempoEstimado).trim()
      : (item.estimated_time || null),
    project_id: projectId,
    project_name: projectName,
    created_at_external: item.dataCriacao || item.created_at_external || null,
    tag: projectName,
    assignee: item.usuarioResponsavel ? String(item.usuarioResponsavel).trim() : (item.assignee || null),
    due_date: item.due_date || item.dueDate || null,
    completed_on_time: status === 'done' ? 1 : null,
    priority,
    week_label: item.week_label || 'Semana 4 (Atual)',
    source,
    updated_at: nowIso
  };
}

function extractUsersFromBridgeTasks(rawTasks) {
  const byEmail = new Map();

  for (const item of rawTasks) {
    if (!item || typeof item !== 'object') continue;
    const rawEmail = String(item.usuarioResponsavel || '').trim();
    if (!rawEmail) continue;

    const key = rawEmail.toLowerCase();
    if (!byEmail.has(key)) {
      const localName = rawEmail.includes('@') ? rawEmail.split('@')[0] : rawEmail;
      byEmail.set(key, {
        nome: localName,
        email: rawEmail,
        professor: false,
        isGlobalManager: key.startsWith('admin@'),
        abaDanielAccess: false,
        tasksCount: 0,
        doneCount: 0
      });
    }

    const entry = byEmail.get(key);
    entry.tasksCount += 1;
    if (mapGaioStatus(item.status, item.progresso) === 'done') {
      entry.doneCount += 1;
    }
  }

  return Array.from(byEmail.values())
    .sort((a, b) => (b.tasksCount - a.tasksCount) || a.nome.localeCompare(b.nome))
    .map((u, idx) => ({
      id: idx + 1,
      ...u
    }));
}

const gaioApiAdapter = {
  name: 'gaio',
  description: 'Adapter oficial das APIs do Ecossistema Gaio (UEG)',

  async fetchGaioUsers(options = {}) {
    const targetUrl = options.url || env.GAIO_USERS_API_URL || env.GAIO_BRIDGE_URL;
    const gaioKey = (options.gaioKey || env.GAIO_SSO_KEY || '').trim();
    const { data, latencyMs, url, status } = await gaioFetch(targetUrl, {
      ...options,
      ...(gaioKey ? { gaioKey } : {})
    });

    const rawList = Array.isArray(data)
      ? data
      : (data && (data.users || data.items || data.content || data.data)) || [];

    const list = Array.isArray(rawList) ? rawList : [];
    const looksLikeBridgeTasks =
      (data && data.entity === 'TAREFAS') ||
      list.some((item) => item && typeof item === 'object' && 'usuarioResponsavel' in item && !('nome' in item));

    const users = looksLikeBridgeTasks ? extractUsersFromBridgeTasks(list) : list;

    return {
      users,
      latencyMs,
      url,
      status
    };
  },

  async fetchDanielTabUsers(options = {}) {
    return this.fetchGaioUsers(options);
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

  async fetchBridgeTasks(options = {}) {
    const nowIso = new Date().toISOString();
    const targetUrl = options.url || env.GAIO_BRIDGE_URL;
    const gaioKey = (options.gaioKey || env.GAIO_SSO_KEY || '').trim();

    if (!gaioKey) {
      throw new Error('GAIO_SSO_KEY não configurada para acessar o GAIO Bridge.');
    }

    const { data, latencyMs, url, status } = await gaioFetch(targetUrl, {
      gaioKey
    });

    const rawList = Array.isArray(data)
      ? data
      : (data && Array.isArray(data.data) ? data.data : (data && (data.tasks || data.items)) || []);

    const tasks = rawList
      .filter((item) => item && typeof item === 'object')
      .map((item, idx) => normalizeBridgeTask(item, nowIso, idx, 'gaio-bridge'));

    const bridgeMeta = {
      source: data?.source || 'GAIO',
      connector: data?.connector || 'papagaio',
      entity: data?.entity || 'TAREFAS',
      count: Number(data?.count ?? tasks.length),
      timestamp: data?.timestamp || nowIso
    };

    return {
      tasks,
      bridgeMeta,
      log: {
        provider: 'gaio',
        domain: 'kanban',
        endpoint: url,
        status: 'success',
        records_ingested: tasks.length,
        latency_ms: latencyMs,
        details: `HTTP ${status} • ${bridgeMeta.entity}: ${tasks.length} tarefas recebidas do GAIO Bridge`
      }
    };
  },

  async fetchKanbanTasks(options = {}) {
    return this.fetchBridgeTasks(options);
  }
};

module.exports = gaioApiAdapter;
module.exports.normalizeBridgeTask = normalizeBridgeTask;
