const express = require('express');
const ingestionService = require('../services/ingestionService');
const { listAvailableAdapters } = require('../adapters');

const router = express.Router();

router.post('/sync', async (req, res, next) => {
  try {
    const provider = req.body?.provider || req.query?.provider || null;
    const domain = req.body?.domain || req.query?.domain || 'all';
    const runtimeStats = req.app.locals.getRuntimeStats ? req.app.locals.getRuntimeStats() : {};

    let result;
    if (domain === 'telemetry') {
      result = await ingestionService.syncExternalTelemetry(runtimeStats, provider);
    } else if (domain === 'kanban') {
      result = await ingestionService.syncExternalKanban(provider);
    } else {
      result = await ingestionService.syncAll(runtimeStats, provider);
    }

    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/telemetry', (req, res) => {
  const result = ingestionService.ingestManualTelemetryJson(req.body);
  if (!result.ok) {
    return res.status(400).json({
      ok: false,
      error: 'Payload JSON inválido. Envie um objeto ou array com pelo menos app_id (api|db|auth|frontend|worker), cpu_pct, ram_gb, users_count.'
    });
  }
  return res.status(201).json({
    ...result,
    message: 'Dados JSON de telemetria ingeridos e salvos no histórico SQLite.'
  });
});

router.post('/kanban', (req, res) => {
  const result = ingestionService.ingestManualKanbanJson(req.body);
  if (!result.ok) {
    return res.status(400).json({
      ok: false,
      error: 'Payload JSON inválido. Envie um objeto ou array de tarefas contendo title, status (todo|doing|done) e tag.'
    });
  }
  return res.status(201).json({
    ...result,
    message: 'Tarefas JSON ingeridas e atualizadas no banco SQLite.'
  });
});

router.get('/logs', (req, res) => {
  const limit = Number(req.query.limit) || 20;
  const data = ingestionService.getIngestionLogs(limit);
  res.json({
    ok: true,
    ...data
  });
});

router.get('/adapters', (_req, res) => {
  res.json({
    ok: true,
    adapters: listAvailableAdapters()
  });
});

module.exports = router;
