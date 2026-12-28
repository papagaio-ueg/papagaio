/**
 * PAPAGaio 🦜 - Cliente HTTP Centralizado para o Backend (/api/*)
 * Arquivo: js/api.js
 *
 * Responsável por toda comunicação entre o Frontend e a API REST do PAPAGaio.
 * Quando as APIs oficiais do Gaio forem ativadas no backend (DATA_PROVIDER=gaio),
 * este cliente continua funcionando sem precisar de alterações no frontend.
 */

(function (global) {
  'use strict';

  const TOKEN_KEY = 'papagaio_auth_token';

  function resolveApiBase() {
    if (global.PAPAGAIO_API_BASE) {
      return global.PAPAGAIO_API_BASE.replace(/\/$/, '');
    }
    if (global.location && global.location.protocol && global.location.protocol.startsWith('http')) {
      // Quando servido pelo próprio Express (em qualquer porta), usa rota relativa; mantém localhost:3000 para Live Server
      const liveServerPorts = ['5500', '5501', '5502'];
      if (!liveServerPorts.includes(global.location.port)) {
        return '/api';
      }
    }
    // Fallback para Live Server ou abertura direta via file://
    return 'http://localhost:3000/api';
  }

  const API_BASE = resolveApiBase();

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || null;
  }

  function setToken(token) {
    if (!token) return;
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TOKEN_KEY, token);
  }

  function clearToken() {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  }

  async function request(path, options = {}) {
    const url = `${API_BASE}${path}`;
    const headers = {
      'Accept': 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    };

    const token = getToken();
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    let data = null;
    try {
      data = await response.json();
    } catch (_err) {
      data = null;
    }

    if (!response.ok) {
      const err = new Error((data && data.error) || `Erro HTTP ${response.status}`);
      err.status = response.status;
      err.payload = data;
      throw err;
    }

    return data;
  }

  global.PapagaioAPI = {
    API_BASE,
    getToken,
    setToken,
    clearToken,

    health() {
      return request('/health');
    },

    // Autenticação e Perfil
    registerStart({ name, email, password }) {
      return request('/auth/register/start', {
        method: 'POST',
        body: { name, email, password }
      });
    },

    registerResend(email) {
      return request('/auth/register/resend', {
        method: 'POST',
        body: { email }
      });
    },

    registerConfirm({ email, code }) {
      return request('/auth/register/confirm', {
        method: 'POST',
        body: { email, code }
      });
    },

    login({ email, password }) {
      return request('/auth/login', {
        method: 'POST',
        body: { email, password }
      });
    },

    logout() {
      return request('/auth/logout', { method: 'POST' });
    },

    getProfile() {
      return request('/profile');
    },

    updateProfile({ name, avatar, avatarType }) {
      return request('/profile', {
        method: 'PUT',
        body: { name, avatar, avatarType }
      });
    },

    // Telemetria (CPU, RAM, Usuários, Uptime, Requisições)
    getTelemetryMetrics(appId = 'all', period = 'dia') {
      const qs = new URLSearchParams({ app: appId, period }).toString();
      return request(`/telemetry/metrics?${qs}`);
    },

    getTelemetryRealtime(appId = 'all') {
      const qs = new URLSearchParams({ app: appId }).toString();
      return request(`/telemetry/realtime?${qs}`);
    },

    // Kanban
    getKanbanSummary() {
      return request('/kanban/summary');
    },

    getKanbanTasks(filters = {}) {
      const qs = new URLSearchParams(filters).toString();
      return request(`/kanban/tasks${qs ? `?${qs}` : ''}`);
    },

    // Ingestão de Dados & Sincronização de APIs Externas
    syncExternalApis(domain = 'all') {
      return request('/ingest/sync', {
        method: 'POST',
        body: { domain }
      });
    },

    ingestTelemetryJson(payload) {
      return request('/ingest/telemetry', {
        method: 'POST',
        body: payload
      });
    },

    getIngestionLogs(limit = 15) {
      return request(`/ingest/logs?limit=${limit}`);
    },

    // Usuários Gaio (gestorgaio.com.br via Backend)
    getGaioUsers() {
      return request('/gaio/users');
    },

    syncGaioUsers(authOptions = null) {
      if (authOptions && (authOptions.sessionCookie || authOptions.bearerToken)) {
        return request('/gaio/users/sync', {
          method: 'POST',
          body: authOptions
        });
      }
      return request('/gaio/users/sync');
    },

    getGaioUsersHistory(limit = 30) {
      return request(`/gaio/users/history?limit=${limit}`);
    },

    ingestGaioUsersJson(payload) {
      return request('/ingest/gaio-users', {
        method: 'POST',
        body: payload
      });
    },

    // Tarefas GAIO Bridge (/api/sso/bridge/papagaio via Backend)
    getGaioTasks(filters = {}) {
      const qs = new URLSearchParams(filters).toString();
      return request(`/gaio/tasks${qs ? `?${qs}` : ''}`);
    },

    syncGaioTasks() {
      return request('/gaio/tasks/sync');
    },

    getGaioTasksHistory(limit = 30) {
      return request(`/gaio/tasks/history?limit=${limit}`);
    },

    ingestGaioTasksJson(payload) {
      return request('/ingest/gaio-tasks', {
        method: 'POST',
        body: payload
      });
    },

    // Integração EMA (https://emma.gestorgaio.com.br via Backend)
    getEmaDashboard(options = {}) {
      const params = {};
      if (options.refresh) params.refresh = '1';
      if (options.historyLimit) params.historyLimit = String(options.historyLimit);
      const qs = new URLSearchParams(params).toString();
      return request(`/ema/dashboard${qs ? `?${qs}` : ''}`);
    },

    syncEma() {
      return request('/ema/sync', { method: 'POST' });
    },

    getEmaAprovadas(filters = {}) {
      const qs = new URLSearchParams(filters).toString();
      return request(`/ema/aprovadas${qs ? `?${qs}` : ''}`);
    },

    getEmaEncerradas(filters = {}) {
      const qs = new URLSearchParams(filters).toString();
      return request(`/ema/encerradas${qs ? `?${qs}` : ''}`);
    },

    getEmaHistory(limit = 60) {
      return request(`/ema/history?limit=${limit}`);
    },

    ingestEmaJson(payload) {
      return request('/ingest/ema', {
        method: 'POST',
        body: payload
      });
    },

    // Integração Sabiá (https://sabia.gestorgaio.com.br via Backend)
    getSabiaDashboard(options = {}) {
      const params = {};
      if (options.refresh) params.refresh = '1';
      if (options.historyLimit) params.historyLimit = String(options.historyLimit);
      const qs = new URLSearchParams(params).toString();
      return request(`/sabia/dashboard${qs ? `?${qs}` : ''}`);
    },

    getSabiaHealth(live = false) {
      return request(`/sabia/health${live ? '?live=1' : ''}`);
    },

    syncSabia(healthOnly = false) {
      return request('/sabia/sync', {
        method: 'POST',
        body: { healthOnly }
      });
    },

    getSabiaHistory(limit = 60) {
      return request(`/sabia/history?limit=${limit}`);
    },

    ingestSabiaJson(payload) {
      return request('/ingest/sabia', {
        method: 'POST',
        body: payload
      });
    }
  };
})(window);
