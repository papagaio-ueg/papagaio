const os = require('os');

const FETCH_TIMEOUT_MS = 6000;

const DISCIPLINE_TAGS = [
  'Frontend',
  'Refatoração',
  'Banco de Dados',
  'Requisitos',
  'Backend'
];

const WEEK_LABELS = [
  'Semana 1',
  'Semana 2',
  'Semana 3',
  'Semana 4 (Atual)'
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

async function fetchJsonWithMetrics(url) {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'PAPAGaio-Backend/1.1'
      }
    });
    const latencyMs = Date.now() - start;
    if (!response.ok) {
      return { ok: false, status: response.status, latencyMs, data: null, error: `HTTP ${response.status}` };
    }
    const data = await response.json();
    return { ok: true, status: response.status, latencyMs, data, error: null };
  } catch (err) {
    const latencyMs = Date.now() - start;
    return {
      ok: false,
      status: 0,
      latencyMs,
      data: null,
      error: err.name === 'AbortError' ? 'Timeout' : err.message
    };
  } finally {
    clearTimeout(timer);
  }
}

function getLocalHostMetrics() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMemRatio = totalMem > 0 ? (totalMem - freeMem) / totalMem : 0.45;

  const cpus = os.cpus() || [];
  let idleTotal = 0;
  let tickTotal = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idleTotal += t.idle;
    tickTotal += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  const cpuPct = tickTotal > 0 ? clamp(((tickTotal - idleTotal) / tickTotal) * 100, 8, 95) : 34;

  return {
    cpuPct: round1(cpuPct),
    memUsedRatio: usedMemRatio,
    hostTotalRamGB: round1(totalMem / (1024 ** 3)),
    cpuCores: cpus.length || 4,
    uptimeSeconds: Math.round(process.uptime())
  };
}

const publicApisAdapter = {
  name: 'public',
  description: 'Adapter de APIs públicas da internet (JSONPlaceholder, DummyJSON, Open-Meteo + Host OS)',

  async fetchTelemetrySnapshot(runtimeStats = {}) {
    const nowIso = new Date().toISOString();
    const host = getLocalHostMetrics();

    const probes = [
      {
        appId: 'api',
        url: 'https://jsonplaceholder.typicode.com/posts?_limit=5',
        ramCapacity: 8.0
      },
      {
        appId: 'db',
        url: 'https://dummyjson.com/products?limit=5',
        ramCapacity: 12.0
      },
      {
        appId: 'auth',
        url: 'https://jsonplaceholder.typicode.com/users',
        ramCapacity: 4.0
      },
      {
        appId: 'worker',
        url: 'https://api.open-meteo.com/v1/forecast?latitude=-16.3285&longitude=-48.9534&current=temperature_2m,wind_speed_10m',
        ramCapacity: 4.0
      }
    ];

    const probeResults = await Promise.all(
      probes.map(async (p) => ({
        ...p,
        result: await fetchJsonWithMetrics(p.url)
      }))
    );

    const samples = [];
    const logs = [];
    let weatherInfo = null;

    for (const item of probeResults) {
      const { appId, url, ramCapacity, result } = item;
      const jitter = (Math.random() * 8) - 4;

      if (result.ok) {
        let cpuPct = 35;
        let ramGB = ramCapacity * 0.5;
        let usersCount = 140;
        let reqPerSec = 320;
        let tempC = 42;

        if (appId === 'api') {
          const count = Array.isArray(result.data) ? result.data.length : 5;
          cpuPct = round1(clamp(32 + (result.latencyMs / 18) + count * 2.1 + jitter, 14, 92));
          ramGB = round1(clamp(3.2 + (cpuPct / 100) * 4.2, 1.5, ramCapacity * 0.94));
          usersCount = Math.round(210 + count * 14 + Math.random() * 45);
          reqPerSec = Math.round(420 + Math.max(50, 400 - result.latencyMs * 0.4) + Math.random() * 80);
          tempC = round1(35 + cpuPct * 0.34);
        } else if (appId === 'db') {
          const products = (result.data && Array.isArray(result.data.products)) ? result.data.products : [];
          const avgStock = products.length
            ? products.reduce((acc, p) => acc + (Number(p.stock) || 30), 0) / products.length
            : 45;
          cpuPct = round1(clamp(38 + (avgStock % 35) + (result.latencyMs / 25) + jitter, 18, 94));
          ramGB = round1(clamp(6.2 + (cpuPct / 100) * 5.1, 3.0, ramCapacity * 0.95));
          usersCount = Math.round(160 + (avgStock % 60) + Math.random() * 35);
          reqPerSec = Math.round(350 + products.length * 22 + Math.random() * 60);
          tempC = round1(36 + cpuPct * 0.35);
        } else if (appId === 'auth') {
          const userRecords = Array.isArray(result.data) ? result.data.length : 10;
          cpuPct = round1(clamp(22 + userRecords * 1.9 + (result.latencyMs / 22) + jitter, 10, 82));
          ramGB = round1(clamp(1.4 + (cpuPct / 100) * 2.1, 0.8, ramCapacity * 0.92));
          usersCount = Math.round(userRecords * 22 + Math.random() * 40);
          reqPerSec = Math.round(210 + userRecords * 12 + Math.random() * 45);
          tempC = round1(33 + cpuPct * 0.31);
        } else if (appId === 'worker') {
          const currentWeather = result.data && result.data.current ? result.data.current : null;
          const ambientTemp = currentWeather ? Number(currentWeather.temperature_2m) : 26;
          const windSpeed = currentWeather ? Number(currentWeather.wind_speed_10m) : 10;
          weatherInfo = currentWeather
            ? { city: 'Anápolis-GO (UEG)', temperatureC: ambientTemp, windSpeedKmh: windSpeed }
            : null;
          cpuPct = round1(clamp(28 + windSpeed * 1.6 + (result.latencyMs / 20) + jitter, 14, 90));
          ramGB = round1(clamp(1.5 + (cpuPct / 100) * 2.2, 0.9, ramCapacity * 0.92));
          usersCount = Math.round(70 + Math.abs(ambientTemp) * 2 + Math.random() * 25);
          reqPerSec = Math.round(160 + windSpeed * 6 + Math.random() * 35);
          tempC = round1(clamp(ambientTemp + cpuPct * 0.38, 32, 82));
        }

        samples.push({
          app_id: appId,
          cpu_pct: cpuPct,
          ram_gb: ramGB,
          users_count: usersCount,
          requests_per_sec: reqPerSec,
          uptime_pct: 99.98,
          latency_ms: result.latencyMs,
          temperature_c: tempC,
          source: 'public-api',
          recorded_at: nowIso,
          app_status: 'online'
        });

        logs.push({
          provider: 'public',
          domain: 'telemetry',
          endpoint: url,
          status: 'success',
          records_ingested: 1,
          latency_ms: result.latencyMs,
          details: `HTTP ${result.status} -> app=${appId}, cpu=${cpuPct}%, ram=${ramGB}GB`
        });
      } else {
        // Graceful fallback so offline/restricted environments still function cleanly
        const fallbackCpu = round1(clamp(35 + Math.random() * 28, 12, 85));
        const fallbackRam = round1(clamp(ramCapacity * (0.35 + Math.random() * 0.35), 0.8, ramCapacity * 0.9));
        samples.push({
          app_id: appId,
          cpu_pct: fallbackCpu,
          ram_gb: fallbackRam,
          users_count: Math.round(120 + Math.random() * 80),
          requests_per_sec: Math.round(240 + Math.random() * 140),
          uptime_pct: 99.5,
          latency_ms: result.latencyMs,
          temperature_c: round1(35 + fallbackCpu * 0.33),
          source: 'public-api-fallback',
          recorded_at: nowIso,
          app_status: 'degraded'
        });

        logs.push({
          provider: 'public',
          domain: 'telemetry',
          endpoint: url,
          status: 'fallback',
          records_ingested: 1,
          latency_ms: result.latencyMs,
          details: `Fallback local aplicado (${result.error}) -> app=${appId}`
        });
      }
    }

    // Add real host OS + Express server telemetry as 'frontend'
    const frontendRamGB = round1(clamp(host.memUsedRatio * 4.0, 0.7, 3.85));
    const expressReqs = Number(runtimeStats.requestsTotal) || 0;
    const frontendSample = {
      app_id: 'frontend',
      cpu_pct: host.cpuPct,
      ram_gb: frontendRamGB,
      users_count: Math.max(45, Math.round(190 + (expressReqs % 120) + Math.random() * 30)),
      requests_per_sec: Math.max(85, Math.round(260 + (Number(runtimeStats.requestsLastMinute) || 0) * 4 + Math.random() * 50)),
      uptime_pct: 100.0,
      latency_ms: 4,
      temperature_c: round1(34 + host.cpuPct * 0.31),
      source: 'host-os',
      recorded_at: nowIso,
      app_status: 'online'
    };

    samples.push(frontendSample);
    logs.push({
      provider: 'public',
      domain: 'telemetry',
      endpoint: 'local://node-os-metrics',
      status: 'success',
      records_ingested: 1,
      latency_ms: 1,
      details: `Host OS (${host.cpuCores} cores, ${host.hostTotalRamGB}GB RAM) -> cpu=${host.cpuPct}%, ram=${frontendRamGB}GB`
    });

    return {
      samples,
      logs,
      externalMeta: {
        provider: 'public',
        weather: weatherInfo,
        host
      }
    };
  },

  async fetchKanbanTasks() {
    const todosUrl = 'https://jsonplaceholder.typicode.com/todos';
    const usersUrl = 'https://jsonplaceholder.typicode.com/users';

    const [todosRes, usersRes] = await Promise.all([
      fetchJsonWithMetrics(todosUrl),
      fetchJsonWithMetrics(usersUrl)
    ]);

    const now = new Date();
    const nowIso = now.toISOString();

    if (todosRes.ok && Array.isArray(todosRes.data) && todosRes.data.length > 0) {
      const usersMap = new Map();
      if (usersRes.ok && Array.isArray(usersRes.data)) {
        for (const u of usersRes.data) {
          usersMap.set(u.id, u.name);
        }
      }

      // Take first 65 items from JSONPlaceholder to match a realistic sprint/month workload
      const selected = todosRes.data.slice(0, 65);
      const tasks = selected.map((item, idx) => {
        let status = 'todo';
        if (item.completed) {
          status = 'done';
        } else if (idx % 3 === 0) {
          status = 'doing';
        }

        const tag = DISCIPLINE_TAGS[(item.userId - 1) % DISCIPLINE_TAGS.length];
        const assignee = usersMap.get(item.userId) || `Integrante Gaio #${item.userId}`;
        const weekLabel = WEEK_LABELS[idx % WEEK_LABELS.length];

        // Due dates spread from -3 days to +10 days
        const dayOffset = (idx % 14) - 3;
        const dueDate = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

        let completedOnTime = null;
        if (status === 'done') {
          completedOnTime = (idx % 7 === 0) ? 0 : 1; // ~85.7% on-time delivery rate
        }

        const priority = dayOffset <= 0 && status !== 'done'
          ? 'urgent'
          : dayOffset <= 2 && status !== 'done'
            ? 'high'
            : 'normal';

        return {
          external_id: `jp-todo-${item.id}`,
          title: capitalize(item.title),
          status,
          tag,
          assignee,
          due_date: dueDate,
          completed_on_time: completedOnTime,
          priority,
          week_label: weekLabel,
          source: 'jsonplaceholder.typicode.com',
          updated_at: nowIso
        };
      });

      return {
        tasks,
        log: {
          provider: 'public',
          domain: 'kanban',
          endpoint: todosUrl,
          status: 'success',
          records_ingested: tasks.length,
          latency_ms: todosRes.latencyMs,
          details: `Ingeridas ${tasks.length} tarefas reais de JSONPlaceholder (/todos + /users)`
        }
      };
    }

    // Offline fallback dataset
    const fallbackTasks = buildFallbackKanbanTasks(now, nowIso);
    return {
      tasks: fallbackTasks,
      log: {
        provider: 'public',
        domain: 'kanban',
        endpoint: todosUrl,
        status: 'fallback',
        records_ingested: fallbackTasks.length,
        latency_ms: todosRes.latencyMs,
        details: `Fallback local aplicado (${todosRes.error || 'sem resposta'})`
      }
    };
  }
};

function buildFallbackKanbanTasks(now, nowIso) {
  const templates = [
    { title: 'Cadastrar usuários no backend', tag: 'Backend', status: 'doing', offset: 0, priority: 'urgent' },
    { title: 'Resolução do erro de autenticação JWT', tag: 'Banco de Dados', status: 'doing', offset: 2, priority: 'high' },
    { title: 'Integrar gráficos de CPU e RAM com API REST', tag: 'Frontend', status: 'done', offset: -2, onTime: 1 },
    { title: 'Modelar tabela histórica de telemetria', tag: 'Banco de Dados', status: 'done', offset: -5, onTime: 1 },
    { title: 'Refatorar camada de adapters para o Gaio', tag: 'Refatoração', status: 'todo', offset: 4, priority: 'normal' },
    { title: 'Validar requisitos de ingestão JSON', tag: 'Requisitos', status: 'done', offset: -1, onTime: 0 }
  ];

  const tasks = [];
  for (let i = 0; i < 40; i++) {
    const t = templates[i % templates.length];
    const due = new Date(now.getTime() + (t.offset + (i % 5)) * 86400000).toISOString().slice(0, 10);
    tasks.push({
      external_id: `fallback-task-${i + 1}`,
      title: i < templates.length ? t.title : `${t.title} #${i + 1}`,
      status: t.status,
      tag: DISCIPLINE_TAGS[i % DISCIPLINE_TAGS.length],
      assignee: `Equipe Papagaio ${(i % 4) + 1}`,
      due_date: due,
      completed_on_time: t.status === 'done' ? (i % 6 === 0 ? 0 : 1) : null,
      priority: t.priority || 'normal',
      week_label: WEEK_LABELS[i % WEEK_LABELS.length],
      source: 'local-fallback',
      updated_at: nowIso
    });
  }
  return tasks;
}

module.exports = publicApisAdapter;
