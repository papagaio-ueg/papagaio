const express = require('express');
const telemetryService = require('../services/telemetryService');

const router = express.Router();

router.get('/applications', (_req, res) => {
  const { list, map } = telemetryService.listApplications();
  res.json({
    ok: true,
    total: list.length,
    applications: list,
    map
  });
});

router.get('/metrics', (req, res) => {
  const appId = String(req.query.app || 'all');
  const period = String(req.query.period || 'dia');
  const data = telemetryService.getTelemetryMetrics({ appId, period });
  res.json({
    ok: true,
    ...data
  });
});

router.get('/realtime', (req, res) => {
  const appId = String(req.query.app || 'all');
  const snapshot = telemetryService.getRealtimeSnapshot(appId);
  res.json({
    ok: true,
    ...snapshot
  });
});

module.exports = router;
