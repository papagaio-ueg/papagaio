const express = require('express');
const ingestionService = require('../services/ingestionService');
const gaioUsersService = require('../services/gaioUsersService');
const emaService = require('../services/emaService');
const sabiaService = require('../services/sabiaService');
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
    } else if (domain === 'gaio-users' || domain === 'users') {
      result = await gaioUsersService.syncGaioUsers();
      result = { ok: true, provider: 'gaio', gaioUsers: result };
    } else if (domain === 'ema') {
      const emaResult = await emaService.syncEma();
      result = { ok: emaResult.ok !== false, provider: 'ema', ema: emaResult };
    } else if (domain === 'sabia') {
      const sabiaResult = await sabiaService.syncSabia();
      result = { ok: sabiaResult.ok !== false, provider: 'sabia', sabia: sabiaResult };
    } else {
      result = await ingestionService.syncAll(runtimeStats, provider);
      const gaioUsersResult = await gaioUsersService.syncGaioUsers();
      result.gaioUsers = {
        total: gaioUsersResult.total,
        status: gaioUsersResult.sync?.status || 'idle'
      };
      if (emaService.getDashboardData().tokenConfigured) {
        const emaResult = await emaService.syncEma();
        result.ema = {
          ok: emaResult.ok !== false,
          aprovadas: emaResult.counts?.aprovadasStored || 0,
          encerradas: emaResult.counts?.encerradasStored || 0,
          status: emaResult.sync?.status || 'idle'
        };
      }
      const sabiaResult = await sabiaService.syncSabia({
        healthOnly: !sabiaService.getDashboardData().tokenConfigured
      });
      result.sabia = {
        ok: sabiaResult.ok !== false,
        health: sabiaResult.health?.status || 'desconhecido',
        versao: sabiaResult.health?.versao || null,
        snapshots: sabiaResult.counts?.snapshotsStored || 0,
        status: sabiaResult.sync?.status || 'idle'
      };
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

router.post('/gaio-users', (req, res) => {
  const result = gaioUsersService.ingestManualGaioUsersJson(req.body);
  if (!result.ok) {
    return res.status(400).json({
      ok: false,
      error: 'Payload JSON inválido. Envie um array de usuários contendo a chave "nome" (ex: [{"id":4,"nome":"djrobn"}]).'
    });
  }
  return res.status(201).json({
    ...result,
    message: 'Usuários Gaio ingeridos e persistidos no banco SQLite (pronto para histórico).'
  });
});

router.post('/gaio-tasks', (req, res) => {
  const result = ingestionService.ingestManualGaioTasksJson(req.body);
  if (!result.ok) {
    return res.status(400).json({
      ok: false,
      error: 'Payload JSON inválido. Envie o JSON do GAIO Bridge (com "data": [...]) ou array de tarefas contendo "titulo".'
    });
  }
  return res.status(201).json({
    ...result,
    message: 'Tarefas do GAIO Bridge ingeridas e persistidas no banco SQLite.'
  });
});

router.post('/ema', (req, res) => {
  const result = emaService.ingestManualEmaJson(req.body);
  if (!result.ok) {
    return res.status(400).json({
      ok: false,
      error: 'Payload JSON inválido. Envie um objeto contendo "resumo", "aprovadas" e/ou "encerradas" no formato das portas do EMA.'
    });
  }
  return res.status(201).json({
    ...result,
    message: 'Dados do EMA ingeridos e persistidos no banco SQLite.'
  });
});

router.post('/sabia', (req, res) => {
  const result = sabiaService.ingestManualSabiaJson(req.body);
  if (!result.ok) {
    return res.status(400).json({
      ok: false,
      error: 'Payload JSON inválido. Envie o objeto Metricas conforme o contrato 1.0.0 do Sabiá (coletado_em, totais, armazenamento, http).'
    });
  }
  return res.status(201).json({
    ...result,
    message: result.deduplicated
      ? 'Coleta Sabiá com este coletado_em já estava registrada (deduplicado).'
      : 'Snapshot de métricas do Sabiá ingerido e salvo no SQLite.'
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
