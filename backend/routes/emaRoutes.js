const express = require('express');
const emaService = require('../services/emaService');

const router = express.Router();

router.get('/dashboard', async (req, res, next) => {
  try {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const historyLimit = Number(req.query.historyLimit) || 60;
    const data = refresh
      ? await emaService.syncEma()
      : emaService.getDashboardData({ historyLimit });

    res.json({
      ok: true,
      ...data
    });
  } catch (err) {
    next(err);
  }
});

router.get('/resumo', (_req, res) => {
  const data = emaService.getDashboardData({ historyLimit: 1 });
  res.json({
    ok: true,
    sourceUrl: `${data.sourceUrl}/resumo`,
    tokenConfigured: data.tokenConfigured,
    resumo: data.resumo,
    counts: data.counts,
    sync: data.sync
  });
});

router.get('/history', (req, res) => {
  const limit = Number(req.query.limit) || 60;
  const snapshots = emaService.getSummaryHistory(limit);
  res.json({
    ok: true,
    total: snapshots.length,
    snapshots
  });
});

router.get('/aprovadas', (req, res) => {
  const items = emaService.listAprovadas({
    natureza: req.query.natureza || null,
    search: req.query.search || null,
    limit: req.query.limit || 200
  });
  res.json({
    ok: true,
    total: items.length,
    items
  });
});

router.get('/encerradas', (req, res) => {
  const items = emaService.listEncerradas({
    encerramento: req.query.encerramento || null,
    natureza: req.query.natureza || null,
    limit: req.query.limit || 200
  });
  res.json({
    ok: true,
    total: items.length,
    items
  });
});

async function handleSync(_req, res, next) {
  try {
    const data = await emaService.syncEma();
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
