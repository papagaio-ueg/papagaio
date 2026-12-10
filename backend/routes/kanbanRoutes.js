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
    tag: req.query.tag || null,
    limit: req.query.limit || 50
  });
  res.json({
    ok: true,
    total: tasks.length,
    tasks
  });
});

module.exports = router;
