const express = require('express');
const sabiaService = require('../services/sabiaService');

const router = express.Router();

router.get('/dashboard', async (req, res, next) => {
  try {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const historyLimit = Number(req.query.historyLimit) || 60;
    const healthLimit = Number(req.query.healthLimit) || 40;
    const data = refresh
      ? await sabiaService.syncSabia()
      : sabiaService.getDashboardData({ historyLimit, healthLimit });

    res.json({
      ok: true,
      ...data
    });
  } catch (err) {
    next(err);
  }
});

router.get('/health', async (req, res, next) => {
  try {
    const live = req.query.live === '1' || req.query.live === 'true';
    const data = live
      ? await sabiaService.syncSabia({ healthOnly: true })
      : sabiaService.getDashboardData({ historyLimit: 1, healthLimit: 20 });

    res.json({
      ok: data.health?.status === 'ok',
      sourceUrl: data.sourceUrl,
      tokenConfigured: data.tokenConfigured,
      health: data.health,
      latencyHistory: data.analytics?.latencyHistory || [],
      sync: data.sync
    });
  } catch (err) {
    next(err);
  }
});

router.get('/history', (req, res) => {
  const limit = Number(req.query.limit) || 60;
  const rows = sabiaService.getMetricsHistory(limit);
  const snapshots = rows.map((row) => {
    let payload = null;
    try {
      payload = row.payload_json ? JSON.parse(row.payload_json) : null;
    } catch (_err) {
      payload = null;
    }
    return {
      id: row.id,
      aplicacao: row.aplicacao,
      versao: row.versao,
      revisao: row.revisao,
      contrato: row.contrato,
      coletadoEm: row.coletado_em,
      recordedAt: row.recorded_at,
      papagaioLatencyMs: row.papagaio_latency_ms,
      metricas: payload
    };
  });

  res.json({
    ok: true,
    total: snapshots.length,
    snapshots
  });
});

async function handleSync(req, res, next) {
  try {
    const healthOnly = req.query.healthOnly === '1' || req.body?.healthOnly === true;
    const data = await sabiaService.syncSabia({ healthOnly });
    res.json({
      ...data,
      ok: data.ok !== false
    });
  } catch (err) {
    next(err);
  }
}

router.get('/sync', handleSync);
router.post('/sync', handleSync);

module.exports = router;
