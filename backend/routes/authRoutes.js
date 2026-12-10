const express = require('express');
const authService = require('../services/authService');
const { requireAuth } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/auth/register/start', (req, res, next) => {
  try {
    const result = authService.startRegistration(req.body || {});
    res.status(201).json({
      ok: true,
      message: 'Código de verificação gerado com sucesso.',
      ...result
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/register/resend', (req, res, next) => {
  try {
    const result = authService.resendVerificationCode(req.body?.email);
    res.json({
      ok: true,
      message: 'Novo código de verificação gerado.',
      ...result
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/register/confirm', (req, res, next) => {
  try {
    const user = authService.confirmRegistration(req.body || {});
    res.status(201).json({
      ok: true,
      message: 'Conta validada e cadastrada com sucesso!',
      user
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/login', (req, res, next) => {
  try {
    const session = authService.login(req.body || {});
    res.json({
      ok: true,
      ...session
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/logout', requireAuth, (req, res) => {
  authService.logout(req.authToken);
  res.json({ ok: true, message: 'Sessão encerrada com sucesso.' });
});

router.get('/profile', requireAuth, (req, res) => {
  res.json({ ok: true, user: req.user });
});

router.put('/profile', requireAuth, (req, res, next) => {
  try {
    const updatedUser = authService.updateProfile(req.user.id, req.body || {});
    res.json({
      ok: true,
      message: 'Perfil atualizado no servidor com sucesso!',
      user: updatedUser
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
