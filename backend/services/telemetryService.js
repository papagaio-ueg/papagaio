const os = require('os');
const { getDb } = require('../db/database');
const { getLastExternalMeta } = require('./ingestionService');

const WEEKDAY_NAMES_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MONTH_NAMES_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function round1(v) {
  return Math.round(Number(v || 0) * 10) / 10;
}

function round2(v) {
  return Math.round(Number(v || 0) * 100) / 100;
}

function computeStats(values, integer = false) {
  if (!values || values.length === 0) {
    return { min: 0, avg: 0, max: 0, current: 0 };
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const current = values[values.length - 1];

  if (integer) {
    return {
      min: Math.round(min),
      avg: Math.round(avg),
      max: Math.round(max),
      current: Math.round(current)
    };
  }
  return {
    min: round1(min),
    avg: round1(avg),
    max: round1(max),
    current: round1(current)
  };
}

function getPeriodConfig(period) {
  const now = new Date();
  switch (period) {
    case 'semana':
      return {
        period: 'semana',
        label: 'Últimos 7 Dias (Semana)',
        sinceIso: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
        bucketFn: (iso) => iso.slice(0, 10), // YYYY-MM-DD
        formatLabel: (bucket) => {
          const [y, m, d] = bucket.split('-').map(Number);
          const date = new Date(Date.UTC(y, m - 1, d));
          return `${WEEKDAY_NAMES_PT[date.getUTCDay()]} (${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')})`;
        }
      };
    case 'mes':
      return {
        period: 'mes',
        label: 'Últimos 30 Dias (Mês)',
        sinceIso: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        bucketFn: (iso) => {
          const diffDays = Math.floor((now.getTime() - new Date(iso).getTime()) / (24 * 60 * 60 * 1000));
          const weekIndex = Math.max(0, Math.min(3, 3 - Math.floor(diffDays / 8)));
          return `W${weekIndex + 1}`;
        },
        formatLabel: (bucket) => {
          const num = bucket.replace('W', '');
          return num === '4' ? 'Semana 4 (Atual)' : `Semana ${num}`;
        }
      };
    case 'ano':
      return {
        period: 'ano',
        label: 'Últimos 12 Meses (Ano)',
        sinceIso: new Date(now.getTime() - 366 * 24 * 60 * 60 * 1000).toISOString(),
        bucketFn: (iso) => iso.slice(0, 7), // YYYY-MM
        formatLabel: (bucket) => {
          const [y, m] = bucket.split('-').map(Number);
          return `${MONTH_NAMES_PT[(m - 1) % 12]}/${String(y).slice(2)}`;
        }
      };
    case 'dia':
    default:
      return {
        period: 'dia',
        label: 'Últimas 24 Horas (Dia)',
        sinceIso: new Date(now.getTime() - 25 * 60 * 60 * 1000).toISOString(),
        bucketFn: (iso) => {
          const dt = new Date(iso);
          const twoHour = Math.floor(dt.getHours() / 2) * 2;
          const datePart = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          return `${datePart} ${String(twoHour).padStart(2, '0')}:00`;
        },
        formatLabel: (bucket) => bucket.split(' ')[1] || bucket
      };
  }
}

function listApplications() {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM applications ORDER BY rowid ASC').all();
  const totalRam = round1(rows.reduce((acc, a) => acc + Number(a.ram_capacity_gb || 0), 0));

  const appsMap = {
    all: {
      id: 'all',
      name: 'Todas as Aplicações',
      fullName: 'Todas as Aplicações (Visão Consolidada)',
      icon: '🌐',
      tech: `Cluster Geral • ${rows.length} Serviços Ativos`,
      port: 'Express API :3000',
      ramCapacityGB: totalRam || 32.0,
      sourceUrl: '/api/telemetry/metrics',
      status: 'online'
    }
  };

  const list = rows.map((r) => {
    const item = {
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      icon: r.icon,
      tech: r.tech,
      port: r.port,
      ramCapacityGB: Number(r.ram_capacity_gb),
      sourceUrl: r.source_url,
      status: r.status
    };
    appsMap[r.id] = item;
    return item;
  });

  return { list, map: appsMap };
}

function aggregateAppSeries(rows, config) {
  const bucketMap = new Map();

  for (const row of rows) {
    const key = config.bucketFn(row.recorded_at);
    if (!bucketMap.has(key)) {
      bucketMap.set(key, {
        cpuSum: 0,
        ramSum: 0,
        usersSum: 0,
        reqSum: 0,
        uptimeSum: 0,
        latencySum: 0,
        tempSum: 0,
        count: 0
      });
    }
    const b = bucketMap.get(key);
    b.cpuSum += Number(row.cpu_pct);
    b.ramSum += Number(row.ram_gb);
    b.usersSum += Number(row.users_count);
    b.reqSum += Number(row.requests_per_sec);
    b.uptimeSum += Number(row.uptime_pct);
    b.latencySum += Number(row.latency_ms);
    b.tempSum += Number(row.temperature_c);
    b.count += 1;
  }

  const sortedKeys = Array.from(bucketMap.keys()).sort();
  return sortedKeys.map((k) => {
    const b = bucketMap.get(k);
    return {
      bucketKey: k,
      label: config.formatLabel(k),
      cpu: round1(b.cpuSum / b.count),
      ramGB: round1(b.ramSum / b.count),
      users: Math.round(b.usersSum / b.count),
      requestsPerSec: Math.round(b.reqSum / b.count),
      uptimePct: round2(b.uptimeSum / b.count),
      latencyMs: round1(b.latencySum / b.count),
      temperatureC: round1(b.tempSum / b.count)
    };
  });
}

function getTelemetryMetrics({ appId = 'all', period = 'dia' } = {}) {
  const db = getDb();
  const config = getPeriodConfig(period);
  const { list: appList, map: appsMap } = listApplications();
  const safeAppId = appsMap[appId] ? appId : 'all';

  // Fetch all samples for the period once (fast in SQLite with index on recorded_at)
  const allRows = db.prepare(`
    SELECT app_id, cpu_pct, ram_gb, users_count, requests_per_sec, uptime_pct, latency_ms, temperature_c, source, recorded_at
    FROM telemetry_samples
    WHERE recorded_at >= ?
    ORDER BY recorded_at ASC
  `).all(config.sinceIso);

  // Group rows per app
  const rowsByApp = {};
  for (const app of appList) {
    rowsByApp[app.id] = [];
  }
  for (const r of allRows) {
    if (rowsByApp[r.app_id]) {
      rowsByApp[r.app_id].push(r);
    }
  }

  // Per-app series and summary table
  const perAppSeries = {};
  const applicationsTable = appList.map((app) => {
    const series = aggregateAppSeries(rowsByApp[app.id], config);
    perAppSeries[app.id] = series;

    const cpuArr = series.map((s) => s.cpu);
    const ramArr = series.map((s) => s.ramGB);
    const usersArr = series.map((s) => s.users);
    const reqArr = series.map((s) => s.requestsPerSec);
    const uptimeArr = series.map((s) => s.uptimePct);
    const lastPoint = series[series.length - 1] || {
      cpu: 0, ramGB: 0, users: 0, requestsPerSec: 0, uptimePct: 99.9, latencyMs: 0, temperatureC: 40
    };

    const cpuStats = computeStats(cpuArr);
    const ramStats = computeStats(ramArr);
    const usersStats = computeStats(usersArr, true);

    return {
      ...app,
      currentCpu: lastPoint.cpu,
      currentRamGB: lastPoint.ramGB,
      currentRamPct: Math.min(100, Math.round((lastPoint.ramGB / app.ramCapacityGB) * 100)),
      currentUsers: lastPoint.users,
      currentRequestsPerSec: lastPoint.requestsPerSec,
      currentLatencyMs: lastPoint.latencyMs,
      uptimePct: uptimeArr.length ? round2(uptimeArr.reduce((a, b) => a + b, 0) / uptimeArr.length) : 99.98,
      cpu: cpuStats,
      ram: ramStats,
      users: usersStats
    };
  });

  // Build selected scope series ('all' consolidated or individual app)
  let selectedSeries = [];
  if (safeAppId === 'all') {
    const bucketIndex = new Map();
    for (const app of appList) {
      for (const point of perAppSeries[app.id]) {
        if (!bucketIndex.has(point.bucketKey)) {
          bucketIndex.set(point.bucketKey, {
            bucketKey: point.bucketKey,
            label: point.label,
            cpuSum: 0,
            ramSum: 0,
            usersSum: 0,
            reqSum: 0,
            uptimeSum: 0,
            latencySum: 0,
            tempSum: 0,
            appCount: 0
          });
        }
        const entry = bucketIndex.get(point.bucketKey);
        entry.cpuSum += point.cpu;
        entry.ramSum += point.ramGB;
        entry.usersSum += point.users;
        entry.reqSum += point.requestsPerSec;
        entry.uptimeSum += point.uptimePct;
        entry.latencySum += point.latencyMs;
        entry.tempSum += point.temperatureC;
        entry.appCount += 1;
      }
    }

    selectedSeries = Array.from(bucketIndex.values())
      .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey))
      .map((e) => ({
        label: e.label,
        cpu: round1(e.cpuSum / Math.max(1, e.appCount)),
        ramGB: round1(e.ramSum),
        users: Math.round(e.usersSum),
        requestsPerSec: Math.round(e.reqSum),
        uptimePct: round2(e.uptimeSum / Math.max(1, e.appCount)),
        latencyMs: round1(e.latencySum / Math.max(1, e.appCount)),
        temperatureC: round1(e.tempSum / Math.max(1, e.appCount))
      }));
  } else {
    selectedSeries = perAppSeries[safeAppId] || [];
  }

  const appMeta = appsMap[safeAppId];
  const cpuSeries = selectedSeries.map((s) => s.cpu);
  const ramGBSeries = selectedSeries.map((s) => s.ramGB);
  const ramPctSeries = ramGBSeries.map((gb) => Math.min(100, round1((gb / appMeta.ramCapacityGB) * 100)));
  const usersSeries = selectedSeries.map((s) => s.users);
  const reqSeries = selectedSeries.map((s) => s.requestsPerSec);
  const uptimeSeries = selectedSeries.map((s) => s.uptimePct);

  const cpuStats = computeStats(cpuSeries);
  const ramStats = computeStats(ramGBSeries);
  const usersStats = computeStats(usersSeries, true);
  const reqStats = computeStats(reqSeries, true);

  const lastPoint = selectedSeries[selectedSeries.length - 1] || {
    cpu: 0, ramGB: 0, users: 0, requestsPerSec: 0, uptimePct: 99.98, latencyMs: 0, temperatureC: 41
  };

  const avgUptime = uptimeSeries.length
    ? round2(uptimeSeries.reduce((a, b) => a + b, 0) / uptimeSeries.length)
    : 99.98;

  // Health score derived from uptime & cpu headroom
  const healthScore = Math.max(70, Math.min(100, Math.round((avgUptime * 0.65) + ((100 - cpuStats.current * 0.4) * 0.35))));

  const totalDbSamples = db.prepare('SELECT COUNT(*) AS total FROM telemetry_samples').get().total;
  const externalMeta = getLastExternalMeta();

  return {
    period: config.period,
    periodLabel: config.label,
    application: appMeta,
    applications: appsMap,
    labels: selectedSeries.map((s) => s.label),
    series: {
      cpu: cpuSeries,
      ramGB: ramGBSeries,
      ramPct: ramPctSeries,
      users: usersSeries,
      requestsPerSec: reqSeries
    },
    stats: {
      cpu: cpuStats,
      ram: {
        ...ramStats,
        capacityGB: appMeta.ramCapacityGB,
        minPct: Math.min(100, Math.round((ramStats.min / appMeta.ramCapacityGB) * 100)),
        avgPct: Math.min(100, Math.round((ramStats.avg / appMeta.ramCapacityGB) * 100)),
        maxPct: Math.min(100, Math.round((ramStats.max / appMeta.ramCapacityGB) * 100))
      },
      users: usersStats,
      requests: reqStats,
      uptimePct: avgUptime
    },
    live: {
      cpuPct: lastPoint.cpu,
      ramGB: lastPoint.ramGB,
      ramPct: Math.min(100, Math.round((lastPoint.ramGB / appMeta.ramCapacityGB) * 100)),
      temperatureC: Math.round(lastPoint.temperatureC),
      requestsPerSec: lastPoint.requestsPerSec,
      usersOnline: lastPoint.users,
      uptimePct: avgUptime,
      healthScore,
      swapUsedGB: round1(Math.min(7.2, 1.4 + (lastPoint.ramGB / appMeta.ramCapacityGB) * 2.6)),
      swapTotalGB: 8.0
    },
    applicationsTable,
    meta: {
      provider: externalMeta.provider || 'public',
      lastSyncAt: externalMeta.lastSyncAt,
      weather: externalMeta.weather,
      totalStoredSamples: totalDbSamples,
      serverUptimeSeconds: Math.round(process.uptime()),
      hostOs: `${os.type()} ${os.release()}`
    }
  };
}

function getRealtimeSnapshot(appId = 'all') {
  const db = getDb();
  const { list: appList, map: appsMap } = listApplications();
  const safeAppId = appsMap[appId] ? appId : 'all';

  const latestPerApp = db.prepare(`
    SELECT t.*
    FROM telemetry_samples t
    INNER JOIN (
      SELECT app_id, MAX(id) AS max_id
      FROM telemetry_samples
      GROUP BY app_id
    ) latest ON t.id = latest.max_id
  `).all();

  if (latestPerApp.length === 0) {
    return {
      appId: safeAppId,
      cpuPct: 35,
      ramGB: 10,
      ramCapacityGB: appsMap[safeAppId].ramCapacityGB,
      usersOnline: 450,
      requestsPerSec: 950,
      uptimePct: 99.98,
      temperatureC: 42,
      recordedAt: new Date().toISOString()
    };
  }

  if (safeAppId !== 'all') {
    const row = latestPerApp.find((r) => r.app_id === safeAppId) || latestPerApp[0];
    return {
      appId: safeAppId,
      cpuPct: round1(row.cpu_pct),
      ramGB: round1(row.ram_gb),
      ramCapacityGB: appsMap[safeAppId].ramCapacityGB,
      usersOnline: row.users_count,
      requestsPerSec: row.requests_per_sec,
      uptimePct: round2(row.uptime_pct),
      temperatureC: Math.round(row.temperature_c),
      recordedAt: row.recorded_at
    };
  }

  const count = latestPerApp.length;
  const avgCpu = round1(latestPerApp.reduce((a, r) => a + r.cpu_pct, 0) / count);
  const sumRam = round1(latestPerApp.reduce((a, r) => a + r.ram_gb, 0));
  const sumUsers = latestPerApp.reduce((a, r) => a + r.users_count, 0);
  const sumReqs = latestPerApp.reduce((a, r) => a + r.requests_per_sec, 0);
  const avgUptime = round2(latestPerApp.reduce((a, r) => a + r.uptime_pct, 0) / count);
  const avgTemp = Math.round(latestPerApp.reduce((a, r) => a + r.temperature_c, 0) / count);

  return {
    appId: 'all',
    cpuPct: avgCpu,
    ramGB: sumRam,
    ramCapacityGB: appsMap.all.ramCapacityGB,
    usersOnline: sumUsers,
    requestsPerSec: sumReqs,
    uptimePct: avgUptime,
    temperatureC: avgTemp,
    activeApps: appList.length,
    recordedAt: latestPerApp[0].recorded_at
  };
}

module.exports = {
  listApplications,
  getTelemetryMetrics,
  getRealtimeSnapshot
};
