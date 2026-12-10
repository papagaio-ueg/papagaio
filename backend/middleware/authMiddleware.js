const authService = require('../services/authService');

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);
  if (token) {
    req.authToken = token;
    req.user = authService.getUserByToken(token);
  }
  next();
}

function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Token de autenticação ausente.' });
  }
  const user = authService.getUserByToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
  req.authToken = token;
  req.user = user;
  next();
}

module.exports = {
  optionalAuth,
  requireAuth
};
