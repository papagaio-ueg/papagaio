const crypto = require('crypto');
const { getDb } = require('../db/database');

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const NAME_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ\s]+$/;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatar: row.avatar || null,
    avatarType: row.avatar_type || 'initials',
    createdAt: row.created_at
  };
}

function generateVerificationCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function startRegistration({ name, email, password }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPass = String(password || '');

  if (cleanName.length < 2 || !NAME_REGEX.test(cleanName)) {
    const err = new Error('O nome deve conter apenas letras (mínimo 2 caracteres, sem números ou símbolos).');
    err.statusCode = 400;
    throw err;
  }

  if (!EMAIL_REGEX.test(cleanEmail)) {
    const err = new Error('Informe um e-mail válido.');
    err.statusCode = 400;
    throw err;
  }

  if (rawPass.length < 6) {
    const err = new Error('A senha deve ter no mínimo 6 caracteres.');
    err.statusCode = 400;
    throw err;
  }

  const db = getDb();
  const code = generateVerificationCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

  db.prepare('DELETE FROM verification_codes WHERE email = ?').run(cleanEmail);
  db.prepare(`
    INSERT INTO verification_codes (email, name, password_hash, code, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(cleanEmail, cleanName, hashPassword(rawPass), code, expiresAt, now.toISOString());

  return {
    email: cleanEmail,
    verificationCode: code,
    expiresAt
  };
}

function resendVerificationCode(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const db = getDb();
  const pending = db.prepare(`
    SELECT id, email, name, password_hash
    FROM verification_codes
    WHERE email = ?
    ORDER BY id DESC
    LIMIT 1
  `).get(cleanEmail);

  if (!pending) {
    const err = new Error('Nenhum cadastro pendente encontrado para este e-mail.');
    err.statusCode = 404;
    throw err;
  }

  const newCode = generateVerificationCode();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  db.prepare('UPDATE verification_codes SET code = ?, expires_at = ? WHERE id = ?')
    .run(newCode, expiresAt, pending.id);

  return {
    email: cleanEmail,
    verificationCode: newCode,
    expiresAt
  };
}

function confirmRegistration({ email, code }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanCode = String(code || '').trim();

  if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) {
    const err = new Error('Informe o e-mail e o código numérico de 6 dígitos.');
    err.statusCode = 400;
    throw err;
  }

  const db = getDb();
  const pending = db.prepare(`
    SELECT * FROM verification_codes
    WHERE email = ?
    ORDER BY id DESC
    LIMIT 1
  `).get(cleanEmail);

  if (!pending) {
    const err = new Error('Código de verificação não encontrado. Inicie o cadastro novamente.');
    err.statusCode = 404;
    throw err;
  }

  if (new Date(pending.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM verification_codes WHERE id = ?').run(pending.id);
    const err = new Error('Código expirado. Solicite um novo código.');
    err.statusCode = 410;
    throw err;
  }

  if (pending.code !== cleanCode) {
    const err = new Error('Código incorreto! Verifique o número exibido na notificação.');
    err.statusCode = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO users (name, email, password_hash, avatar, avatar_type, verified, created_at, updated_at)
    VALUES (?, ?, ?, NULL, 'initials', 1, ?, ?)
    ON CONFLICT(email) DO UPDATE SET
      name = excluded.name,
      password_hash = excluded.password_hash,
      verified = 1,
      updated_at = excluded.updated_at
  `).run(pending.name, pending.email, pending.password_hash, nowIso, nowIso);

  db.prepare('DELETE FROM verification_codes WHERE email = ?').run(cleanEmail);

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
  return sanitizeUser(user);
}

function login({ email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPass = String(password || '');

  if (!EMAIL_REGEX.test(cleanEmail) || !rawPass) {
    const err = new Error('Informe um e-mail válido e sua senha.');
    err.statusCode = 400;
    throw err;
  }

  const db = getDb();
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);

  if (!userRow) {
    const err = new Error('Conta não encontrada. Cadastre-se ou use a conta demo aluno@ueg.br / 123456.');
    err.statusCode = 401;
    throw err;
  }

  if (!verifyPassword(rawPass, userRow.password_hash)) {
    const err = new Error('Senha incorreta.');
    err.statusCode = 401;
    throw err;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO sessions (token, user_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(token, userRow.id, now.toISOString(), expiresAt);

  return {
    token,
    expiresAt,
    user: sanitizeUser(userRow)
  };
}

function getUserByToken(token) {
  if (!token) return null;
  const db = getDb();
  const row = db.prepare(`
    SELECT u.*, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  return sanitizeUser(row);
}

function logout(token) {
  if (!token) return;
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function updateProfile(userId, { name, avatar, avatarType }) {
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) {
    const err = new Error('O nome de exibição deve ter pelo menos 2 caracteres.');
    err.statusCode = 400;
    throw err;
  }

  const validTypes = ['initials', 'preset', 'image'];
  const safeType = validTypes.includes(avatarType) ? avatarType : 'initials';
  const safeAvatar = safeType === 'initials' ? null : (avatar || null);

  if (safeType === 'image' && safeAvatar && safeAvatar.length > 3 * 1024 * 1024) {
    const err = new Error('A imagem excede o limite máximo permitido (2MB).');
    err.statusCode = 413;
    throw err;
  }

  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE users
    SET name = ?, avatar = ?, avatar_type = ?, updated_at = ?
    WHERE id = ?
  `).run(cleanName, safeAvatar, safeType, nowIso, userId);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  return sanitizeUser(updated);
}

module.exports = {
  startRegistration,
  resendVerificationCode,
  confirmRegistration,
  login,
  getUserByToken,
  logout,
  updateProfile
};
