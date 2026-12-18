const express = require('express');
const kanbanService = require('../services/kanbanService');

const router = express.Router();

router.get('/summary', (_req, res) => {
  const summary = kanbanService.getKanbanSummary();
  res.json({
    ok: true,
    ...summary
  });
});

router.get('/tasks', (req, res) => {
  const tasks = kanbanService.listTasks({
    status: req.query.status || null,
    rawStatus: req.query.rawStatus || null,
    tag: req.query.project || req.query.tag || null,
    assignee: req.query.assignee || null,
    search: req.query.search || null,
    limit: req.query.limit || 100
  });
  res.json({
    ok: true,
    total: tasks.length,
    tasks
  });
});

module.exports = router;
