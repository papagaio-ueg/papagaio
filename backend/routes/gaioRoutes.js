const express = require('express');
const gaioUsersService = require('../services/gaioUsersService');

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

module.exports = router;
