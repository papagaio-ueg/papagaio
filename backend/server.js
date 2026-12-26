const path = require('path');
const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const { getDb } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { listAvailableAdapters } = require('./adapters');
const ingestionService = require('./services/ingestionService');
const gaioUsersService = require('./services/gaioUsersService');
const emaService = require('./services/emaService');

const authRoutes = require('./routes/authRoutes');
const telemetryRoutes = require('./routes/telemetryRoutes');
const kanbanRoutes = require('./routes/kanbanRoutes');
const ingestionRoutes = require('./routes/ingestionRoutes');
const gaioRoutes = require('./routes/gaioRoutes');
const emaRoutes = require('./routes/emaRoutes');

function createApp() {
  // Inicializa banco SQLite e histórico base
  getDb();
  seedDatabase();

  const app = express();

  // Contadores de requisições reais do backend (para telemetria e health)
  let requestsTotal = 0;
  const recentRequestTimestamps = [];

  app.locals.getRuntimeStats = () => {
    const oneMinuteAgo = Date.now() - 60000;
    while (recentRequestTimestamps.length && recentRequestTimestamps[0] < oneMinuteAgo) {
      recentRequestTimestamps.shift();
    }
    return {
      requestsTotal,
      requestsLastMinute: recentRequestTimestamps.length,
      uptimeSeconds: Math.round(process.uptime())
    };
  };

  // Middlewares base
  app.use(cors());
  app.use(express.json({ limit: '4mb' }));

  app.use((req, _res, next) => {
    if (req.path.startsWith('/api')) {
      requestsTotal += 1;
      recentRequestTimestamps.push(Date.now());
    }
    next();
  });

  // Healthcheck & diagnóstico do servidor
  app.get('/api/health', (_req, res) => {
    const db = getDb();
    const samplesCount = db.prepare('SELECT COUNT(*) AS total FROM telemetry_samples').get().total;
    const tasksCount = db.prepare('SELECT COUNT(*) AS total FROM kanban_tasks').get().total;
    const usersCount = db.prepare('SELECT COUNT(*) AS total FROM users').get().total;
    const gaioUsersCount = db.prepare('SELECT COUNT(*) AS total FROM gaio_users WHERE active = 1').get().total;
    const emaAprovadasCount = db.prepare('SELECT COUNT(*) AS total FROM ema_aprovadas').get().total;
    const emaEncerradasCount = db.prepare('SELECT COUNT(*) AS total FROM ema_encerradas').get().total;
    const emaSnapshotsCount = db.prepare('SELECT COUNT(*) AS total FROM ema_summary_history').get().total;

    res.json({
      ok: true,
      service: 'PAPAGaio Backend API',
      version: '1.1.0',
      provider: env.DATA_PROVIDER,
      adapters: listAvailableAdapters(),
      emaTokenConfigured: Boolean(env.EMA_API_TOKEN),
      runtime: app.locals.getRuntimeStats(),
      database: {
        engine: 'sqlite (node:sqlite)',
        telemetrySamples: samplesCount,
        kanbanTasks: tasksCount,
        registeredUsers: usersCount,
        gaioUsers: gaioUsersCount,
        emaAprovadas: emaAprovadasCount,
        emaEncerradas: emaEncerradasCount,
        emaSummarySnapshots: emaSnapshotsCount
      },
      lastSync: ingestionService.getLastExternalMeta(),
      timestamp: new Date().toISOString()
    });
  });

  // Rotas REST da API
  app.use('/api', authRoutes);
  app.use('/api/telemetry', telemetryRoutes);
  app.use('/api/kanban', kanbanRoutes);
  app.use('/api/ingest', ingestionRoutes);
  app.use('/api/gaio', gaioRoutes);
  app.use('/api/ema', emaRoutes);

  // Tratamento padronizado de erros JSON para /api/*
  app.use('/api', (req, res) => {
    res.status(404).json({ ok: false, error: `Rota não encontrada: ${req.method} ${req.originalUrl}` });
  });

  app.use((err, _req, res, _next) => {
    const status = err.statusCode || 500;
    if (status >= 500) {
      console.error('[PAPAGaio API Error]', err);
    }
    res.status(status).json({
      ok: false,
      error: err.message || 'Erro interno do servidor.'
    });
  });

  // Servir arquivos estáticos do frontend (index.html, dashboard.html, css/, js/, assets/)
  app.use('/assets', express.static(path.join(env.ROOT_DIR, 'assets')));
  app.use('/css', express.static(path.join(env.ROOT_DIR, 'css')));
  app.use('/js', express.static(path.join(env.ROOT_DIR, 'js')));

  app.get('/', (_req, res) => {
    res.sendFile(path.join(env.ROOT_DIR, 'index.html'));
  });
  app.get('/index.html', (_req, res) => {
    res.sendFile(path.join(env.ROOT_DIR, 'index.html'));
  });
  app.get('/dashboard.html', (_req, res) => {
    res.sendFile(path.join(env.ROOT_DIR, 'dashboard.html'));
  });

  return app;
}

async function startServer() {
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    console.log('');
    console.log('🦜 ======================================================');
    console.log(`   PAPAGaio Backend & Frontend rodando em http://localhost:${env.PORT}`);
    console.log(`   Provedor de APIs ativo : ${env.DATA_PROVIDER.toUpperCase()}`);
    console.log(`   Banco SQLite local     : ${env.SQLITE_PATH}`);
    console.log(`   Conta demo             : aluno@ueg.br / 123456`);
    console.log('   ======================================================');
    console.log('');
  });

  // Primeira ingestão automática ao iniciar o backend (popula Kanban real e 1ª leitura live)
  try {
    const syncReport = await ingestionService.syncAll(app.locals.getRuntimeStats());
    console.log(
      `[Ingestão Inicial] Concluída (${syncReport.provider}): ` +
      `${syncReport.telemetry.recordsIngested} métricas + ${syncReport.kanban.recordsIngested} tarefas Kanban.`
    );
  } catch (err) {
    console.warn('[Ingestão Inicial] Aviso:', err.message);
  }

  try {
    const gaioUsersReport = await gaioUsersService.syncGaioUsers();
    if (gaioUsersReport.sync?.status === 'success') {
      console.log(`[Usuários Gaio] Sincronizados: ${gaioUsersReport.total} usuário(s) de ${gaioUsersReport.sourceUrl}.`);
    } else if (gaioUsersReport.sync?.error) {
      console.warn(`[Usuários Gaio] Aviso na sincronização inicial: ${gaioUsersReport.sync.error}`);
    }
  } catch (err) {
    console.warn('[Usuários Gaio] Aviso:', err.message);
  }

  // Sincronização inicial do EMA (somente se EMA_API_TOKEN / PAPAGAIO_TOKEN estiver definido no .env)
  if (env.EMA_API_TOKEN) {
    try {
      const emaReport = await emaService.syncEma();
      if (emaReport.ok) {
        console.log(
          `[EMA] Sincronizado: ${emaReport.counts.aprovadasStored} aprovada(s) + ` +
          `${emaReport.counts.encerradasStored} encerrada(s) (${emaReport.counts.historySnapshots} snapshot(s) de resumo).`
        );
      } else if (emaReport.error) {
        console.warn(`[EMA] Aviso na sincronização inicial: ${emaReport.error}`);
      }
    } catch (err) {
      console.warn('[EMA] Aviso:', err.message);
    }
  } else {
    console.log('[EMA] Integração pronta. Defina EMA_API_TOKEN (ou PAPAGAIO_TOKEN) no .env para ativar a coleta automática.');
  }

  // Agendamento periódico de ingestão (padrão: a cada 5 minutos)
  if (env.INGEST_INTERVAL_SECONDS > 0) {
    const intervalMs = env.INGEST_INTERVAL_SECONDS * 1000;
    const timer = setInterval(async () => {
      try {
        await ingestionService.syncExternalTelemetry(app.locals.getRuntimeStats());
      } catch (err) {
        console.warn('[Ingestão Agendada] Falha:', err.message);
      }
      if (env.EMA_API_TOKEN) {
        try {
          await emaService.syncEma();
        } catch (err) {
          console.warn('[EMA Agendado] Falha:', err.message);
        }
      }
    }, intervalMs);
    timer.unref();
  }

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { createApp, startServer };
