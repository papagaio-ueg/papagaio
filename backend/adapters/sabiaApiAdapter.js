const env = require('../config/env');

const DEFAULT_RETRY_DELAYS_MS = [500, 1500];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveBaseUrl(options = {}) {
  return String(options.baseUrl || env.SABIA_API_URL || 'https://sabia.gestorgaio.com.br')
    .trim()
    .replace(/\/$/, '');
}

function resolveToken(options = {}) {
  const raw = options.token !== undefined ? options.token : env.SABIA_PAPAGAIO_TOKEN;
  return String(raw || '').trim();
}

function buildStatusHint(status, detail) {
  const suffix = detail ? ` (${String(detail).trim()})` : '';
  switch (status) {
    case 401:
      return `Token do Sabiá ausente ou incorreto (HTTP 401). Confira SABIA_PAPAGAIO_TOKEN no .env do servidor.${suffix}`;
    case 503:
      return `Integração não configurada no Sabiá ou serviço indisponível (HTTP 503).${suffix}`;
    default:
      return `Sabiá respondeu com HTTP ${status}.${suffix}`;
  }
}

/**
 * Executa chamada GET ao Sabiá com timeout de 10s (padrão) e retentativa progressiva
 * em HTTP 503 ou falhas de rede/timeout, conforme contrato de monitoramento 1.0.0.
 */
async function sabiaFetch(endpointPath, options = {}) {
  const baseUrl = resolveBaseUrl(options);
  const timeoutMs = Number(options.timeoutMs || env.SABIA_TIMEOUT_MS || 10000);
  const requiresAuth = Boolean(options.requiresAuth);
  const retryDelaysMs = Array.isArray(options.retryDelaysMs)
    ? options.retryDelaysMs
    : DEFAULT_RETRY_DELAYS_MS;
  const normalizedPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const url = `${baseUrl}${normalizedPath}`;

  let authHeader = null;
  if (requiresAuth) {
    const token = resolveToken(options);
    if (!token) {
      const error = new Error(
        'Token do Sabiá não configurado no servidor. Defina SABIA_PAPAGAIO_TOKEN no arquivo .env do backend.'
      );
      error.code = 'TOKEN_MISSING';
      error.httpStatus = 0;
      error.latencyMs = 0;
      error.attempts = 0;
      error.url = url;
      error.upstreamMessage = error.message;
      throw error;
    }
    authHeader = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  }

  let lastError = null;
  const maxAttempts = 1 + retryDelaysMs.length;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = { Accept: 'application/json' };
      if (authHeader) headers.Authorization = authHeader;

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
        const detail = (parsed && (parsed.detail || parsed.message || parsed.error)) || '';
        const msg = buildStatusHint(res.status, detail);
        const error = new Error(msg);
        error.code = res.status === 401
          ? 'AUTH_ERROR'
          : res.status === 503
            ? 'SERVICE_UNAVAILABLE'
            : 'HTTP_ERROR';
        error.httpStatus = res.status;
        error.latencyMs = latencyMs;
        error.attempts = attempt;
        error.url = url;
        error.upstreamMessage = msg;

        // Retentativa progressiva apenas em 503 (nunca em 401)
        if (res.status === 503 && attempt < maxAttempts) {
          lastError = error;
          await sleep(retryDelaysMs[attempt - 1]);
          continue;
        }
        throw error;
      }

      if (parsed === null) {
        const error = new Error(`Resposta inesperada (não JSON) recebida de ${url}.`);
        error.code = 'INVALID_JSON';
        error.httpStatus = res.status;
        error.latencyMs = latencyMs;
        error.attempts = attempt;
        error.url = url;
        error.upstreamMessage = error.message;
        throw error;
      }

      return {
        data: parsed,
        status: res.status,
        latencyMs,
        attempts: attempt,
        url
      };
    } catch (err) {
      if (err.code && err.code !== 'NETWORK_ERROR' && err.code !== 'TIMEOUT') {
        throw err;
      }
      const isTimeout = err.name === 'AbortError' || err.code === 'TIMEOUT';
      const msg = isTimeout ? `Timeout (${timeoutMs}ms) ao acessar ${url}` : err.message;
      const error = new Error(msg);
      error.code = isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR';
      error.httpStatus = 0;
      error.latencyMs = Date.now() - start;
      error.attempts = attempt;
      error.url = url;
      error.upstreamMessage = msg;
      lastError = error;

      if (attempt < maxAttempts) {
        await sleep(retryDelaysMs[attempt - 1]);
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

const sabiaApiAdapter = {
  name: 'sabia',
  description: 'Adapter oficial de monitoramento do Sabiá (contrato 1.0.0 — sabia.gestorgaio.com.br)',

  isConfigured(options = {}) {
    return Boolean(resolveToken(options));
  },

  getBaseUrl(options = {}) {
    return resolveBaseUrl(options);
  },

  async fetchSaude(options = {}) {
    return sabiaFetch('/api/v1/saude', {
      ...options,
      requiresAuth: false
    });
  },

  async fetchVersao(options = {}) {
    return sabiaFetch('/api/v1/versao', {
      ...options,
      requiresAuth: false
    });
  },

  async fetchMetricas(options = {}) {
    return sabiaFetch('/api/v1/papagaio/metricas', {
      ...options,
      requiresAuth: true
    });
  }
};

module.exports = sabiaApiAdapter;
