const env = require('../config/env');

const MAX_PAGE_SIZE = 500;
const MAX_SAFETY_PAGES = 200;
const MAX_AUTO_RETRY_AFTER_SEC = 15;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildStatusHint(status, retryAfterSec) {
  switch (status) {
    case 400:
      return 'Filtro ou página com valor inválido (HTTP 400). Confira os parâmetros encerramento, page e size.';
    case 401:
      return 'Token do EMA ausente ou inválido (HTTP 401). Confira EMA_API_TOKEN (ou PAPAGAIO_TOKEN) no .env do servidor.';
    case 429:
      return retryAfterSec
        ? `Limite de 600 chamadas/min do EMA excedido (HTTP 429). Aguarde ${retryAfterSec}s antes de tentar novamente.`
        : 'Limite de 600 chamadas/min do EMA excedido (HTTP 429). Aguarde alguns segundos antes de tentar novamente.';
    case 503:
      return 'Token do Papagaio ainda não está configurado no servidor do EMA (HTTP 503). Avise a equipe do EMA.';
    default:
      return `EMA respondeu com HTTP ${status}.`;
  }
}

function resolveBaseUrl(options = {}) {
  return String(options.baseUrl || env.EMA_API_URL || 'https://emma.gestorgaio.com.br/api/integracao/papagaio')
    .trim()
    .replace(/\/$/, '');
}

function resolveToken(options = {}) {
  const raw = options.token !== undefined ? options.token : env.EMA_API_TOKEN;
  return String(raw || '').trim();
}

/**
 * Executa uma chamada GET autenticada nas portas do Papagaio no EMA.
 * O token é lido estritamente do ambiente do servidor (nunca do navegador).
 */
async function emaFetch(pathWithQuery, options = {}, attempt = 0) {
  const baseUrl = resolveBaseUrl(options);
  const token = resolveToken(options);
  const timeoutMs = Number(options.timeoutMs || env.EMA_TIMEOUT_MS || 10000);
  const normalizedPath = pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`;
  const url = `${baseUrl}${normalizedPath}`;

  if (!token) {
    const error = new Error(
      'Token do EMA não configurado no servidor. Defina EMA_API_TOKEN (ou PAPAGAIO_TOKEN) no arquivo .env do backend.'
    );
    error.code = 'TOKEN_MISSING';
    error.httpStatus = 0;
    error.latencyMs = 0;
    error.url = url;
    error.upstreamMessage = error.message;
    throw error;
  }

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const authHeader = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Authorization: authHeader
      }
    });

    const latencyMs = Date.now() - start;
    const rawText = await res.text();
    let parsed = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch (_err) {
      parsed = null;
    }

    if (res.status === 429) {
      const retryHeader = res.headers.get('retry-after');
      const retryAfterSec = retryHeader && Number.isFinite(Number(retryHeader))
        ? Math.max(1, Math.ceil(Number(retryHeader)))
        : null;

      if (attempt === 0 && retryAfterSec && retryAfterSec <= MAX_AUTO_RETRY_AFTER_SEC) {
        await sleep(retryAfterSec * 1000);
        return emaFetch(pathWithQuery, options, attempt + 1);
      }

      const hint = buildStatusHint(429, retryAfterSec);
      const error = new Error(hint);
      error.code = 'RATE_LIMITED';
      error.httpStatus = 429;
      error.retryAfterSec = retryAfterSec;
      error.latencyMs = latencyMs;
      error.url = url;
      error.upstreamMessage = hint;
      throw error;
    }

    if (!res.ok) {
      const upstreamDetail = (parsed && (parsed.error || parsed.message)) || '';
      const hint = buildStatusHint(res.status, null);
      const fullMessage = upstreamDetail ? `${hint} (${String(upstreamDetail).trim()})` : hint;
      const error = new Error(fullMessage);
      error.code = res.status === 401
        ? 'AUTH_ERROR'
        : res.status === 503
          ? 'SERVICE_UNAVAILABLE'
          : res.status === 400
            ? 'BAD_REQUEST'
            : 'HTTP_ERROR';
      error.httpStatus = res.status;
      error.latencyMs = latencyMs;
      error.url = url;
      error.upstreamMessage = fullMessage;
      throw error;
    }

    if (parsed === null) {
      const error = new Error(`Resposta inesperada (não JSON) recebida de ${url}.`);
      error.code = 'INVALID_JSON';
      error.httpStatus = res.status;
      error.latencyMs = latencyMs;
      error.url = url;
      error.upstreamMessage = error.message;
      throw error;
    }

    return {
      data: parsed,
      latencyMs,
      url,
      status: res.status
    };
  } catch (err) {
    if (err.code || err.httpStatus) throw err;
    const isTimeout = err.name === 'AbortError';
    const msg = isTimeout ? `Timeout (${timeoutMs}ms) ao acessar ${url}` : err.message;
    const error = new Error(msg);
    error.code = isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR';
    error.httpStatus = 0;
    error.latencyMs = Date.now() - start;
    error.url = url;
    error.upstreamMessage = msg;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPaginated(porta, extraParams = {}, options = {}) {
  const pageSize = Math.max(1, Math.min(MAX_PAGE_SIZE, Number(options.size) || MAX_PAGE_SIZE));
  const items = [];
  let page = 0;
  let totalPages = 1;
  let totalElements = 0;
  let totalLatencyMs = 0;
  let pagesFetched = 0;
  let firstUrl = `${resolveBaseUrl(options)}/${porta}`;

  while (page < totalPages && pagesFetched < MAX_SAFETY_PAGES) {
    const qs = new URLSearchParams({
      ...extraParams,
      page: String(page),
      size: String(pageSize)
    });
    const res = await emaFetch(`/${porta}?${qs.toString()}`, options);
    if (page === 0) firstUrl = res.url;

    totalLatencyMs += res.latencyMs;
    pagesFetched += 1;

    const content = Array.isArray(res.data?.content)
      ? res.data.content
      : (Array.isArray(res.data) ? res.data : []);
    items.push(...content);

    const pageInfo = res.data?.page || {};
    const reportedTotalPages = Number(pageInfo.totalPages);
    const reportedTotalElements = Number(pageInfo.totalElements);

    if (Number.isFinite(reportedTotalElements)) {
      totalElements = reportedTotalElements;
    } else {
      totalElements = items.length;
    }

    if (Number.isFinite(reportedTotalPages)) {
      totalPages = Math.max(0, reportedTotalPages);
    } else {
      break;
    }

    page += 1;
  }

  return {
    items,
    totalElements,
    totalPages,
    pagesFetched,
    latencyMs: totalLatencyMs,
    url: firstUrl
  };
}

const emaApiAdapter = {
  name: 'ema',
  description: 'Adapter oficial de leitura das portas do Papagaio no EMA (emma.gestorgaio.com.br)',

  isConfigured(options = {}) {
    return Boolean(resolveToken(options));
  },

  getBaseUrl(options = {}) {
    return resolveBaseUrl(options);
  },

  async fetchResumo(options = {}) {
    const { data, latencyMs, url, status } = await emaFetch('/resumo', options);
    return {
      resumo: {
        aguardandoAnalise: Math.max(0, Math.round(Number(data.aguardandoAnalise) || 0)),
        emAnalise: Math.max(0, Math.round(Number(data.emAnalise) || 0)),
        emDiligencia: Math.max(0, Math.round(Number(data.emDiligencia) || 0)),
        aprovadas: Math.max(0, Math.round(Number(data.aprovadas) || 0)),
        recusadas: Math.max(0, Math.round(Number(data.recusadas) || 0)),
        apagadas: Math.max(0, Math.round(Number(data.apagadas) || 0)),
        geradoEm: data.geradoEm ? String(data.geradoEm) : new Date().toISOString()
      },
      latencyMs,
      url,
      status
    };
  },

  async fetchAprovadas(options = {}) {
    return fetchPaginated('aprovadas', {}, options);
  },

  async fetchEncerradas(options = {}) {
    const extra = {};
    if (options.encerramento === 'REPROVADA' || options.encerramento === 'CANCELADA') {
      extra.encerramento = options.encerramento;
    }
    return fetchPaginated('encerradas', extra, options);
  },

  async fetchAll(options = {}) {
    const [resumoRes, aprovadasRes, encerradasRes] = await Promise.all([
      this.fetchResumo(options),
      this.fetchAprovadas(options),
      this.fetchEncerradas(options)
    ]);

    return {
      resumo: resumoRes.resumo,
      aprovadas: aprovadasRes.items,
      encerradas: encerradasRes.items,
      meta: {
        baseUrl: resolveBaseUrl(options),
        resumoUrl: resumoRes.url,
        aprovadasUrl: aprovadasRes.url,
        encerradasUrl: encerradasRes.url,
        latencyMs: resumoRes.latencyMs + aprovadasRes.latencyMs + encerradasRes.latencyMs,
        pagesFetched: 1 + aprovadasRes.pagesFetched + encerradasRes.pagesFetched
      }
    };
  }
};

module.exports = emaApiAdapter;
