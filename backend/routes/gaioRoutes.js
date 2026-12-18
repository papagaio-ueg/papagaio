const express = require('express');
const gaioUsersService = require('../services/gaioUsersService');
const kanbanService = require('../services/kanbanService');
const ingestionService = require('../services/ingestionService');

const router = express.Router();

router.get('/users', async (req, res, next) => {
  try {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await gaioUsersService.getGaioUsers({ refresh });
    res.json({
      ok: true,
      ...data
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users/sync', async (_req, res, next) => {
  try {
    const data = await gaioUsersService.syncGaioUsers();
    res.json({
      ok: true,
      ...data
    });
  } catch (err) {
    next(err);
  }
});

router.post('/users/sync', async (req, res, next) => {
  try {
    const data = await gaioUsersService.syncGaioUsers({
      sessionCookie: req.body?.sessionCookie,
      bearerToken: req.body?.bearerToken
    });
    res.json({
      ok: true,
      ...data
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users/history', (req, res) => {
  const limit = Number(req.query.limit) || 30;
  const snapshots = gaioUsersService.getGaioUsersHistory(limit);
  res.json({
    ok: true,
    total: snapshots.length,
    snapshots
  });
});

// Tarefas do GAIO Bridge (/api/sso/bridge/papagaio) via Backend -> SQLite
router.get('/tasks', (req, res) => {
  const tasks = kanbanService.listTasks({
    status: req.query.status || null,
    rawStatus: req.query.rawStatus || null,
    tag: req.query.project || req.query.tag || null,
    assignee: req.query.assignee || null,
    search: req.query.search || null,
    limit: req.query.limit || 200
  });
  const summary = kanbanService.getKanbanSummary();
  res.json({
    ok: true,
    total: tasks.length,
    summary,
    tasks
  });
});

router.get('/tasks/sync', async (_req, res, next) => {
  try {
    const syncResult = await ingestionService.syncExternalKanban('gaio');
    const summary = kanbanService.getKanbanSummary();
    res.json({
      ok: syncResult.ok !== false,
      ...syncResult,
      summary
    });
  } catch (err) {
    next(err);
  }
});

router.post('/tasks/sync', async (_req, res, next) => {
  try {
    const syncResult = await ingestionService.syncExternalKanban('gaio');
    const summary = kanbanService.getKanbanSummary();
    res.json({
      ok: syncResult.ok !== false,
      ...syncResult,
      summary
    });
  } catch (err) {
    next(err);
  }
});

router.get('/tasks/history', (req, res) => {
  const limit = Number(req.query.limit) || 30;
  const snapshots = kanbanService.getTasksHistory(limit);
  res.json({
    ok: true,
    total: snapshots.length,
    snapshots
  });
});

module.exports = router;
