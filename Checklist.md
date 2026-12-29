# Checklist de Desenvolvimento - PAPAGaio 🦜

Status do Projeto: 🟢 **Concluído e Atualizado**

---

## 📋 Fase 1: Planejamento e Decisões Alinhadas
- [x] Criação do arquivo de documentação de contexto (`context.md`)
- [x] Criação da lista de verificação de requisitos (`Checklist.md`)
- [x] Decisão de Gráficos: Chart.js via CDN aprovado
- [x] Decisão de Escopo: Remoção do requisito de cargos (Aluno/Professor), foco em Dashboard consolidado único
- [x] Decisão de Verificação: Notificação Toast dinâmica com o código de 6 dígitos
- [x] Decisão Visual Atualizada: **Tema Dark Slate com Paleta Oficial da Arara** (`#0B1120` Midnight Navy, Azul Royal `#2563EB`/`#3B82F6`, Verde Esmeralda `#10B981`, Laranja Quente `#F97316` e tipografia branca/clara `#FFFFFF`/`#E2E8F0` com 100% de contraste e legibilidade, eliminando problemas de fundo branco e texto invisível)

---

## 🎨 Fase 2: Identidade Visual e Estilos Globais (`css/style.css`)
- [x] Integração do novo emblema oficial circular da Arara em `assets/logo.png` e `assets/favicon.png` com transparência real
- [x] Definição do Design System em Tema Dark Slate (`#0B1120` e `#162032`) com tipografia nítida (`#FFFFFF` e `#E2E8F0`)
- [x] Estilos base de tipografia, resets, sombras profundas e bordas arredondadas modernas
- [x] Estilização dos componentes reutilizáveis:
  - [x] Formulários e inputs com fundo escuro, texto branco visível, placeholder suave e foco em Azul Royal
  - [x] Botões primários com gradiente Azul Royal para Verde Esmeralda com efeito hover dinâmico
  - [x] Cards de métricas com indicadores e badges coloridos no tema escuro
  - [x] Toast notification moderno flutuante com borda azul e badge de código visível
- [x] Garantia de responsividade completa (*Mobile-first*, Tablets e Desktops)

---

## 🔐 Fase 3: Autenticação e Validações (`index.html` e `js/auth.js`)
- [x] Estruturação semântica do `index.html` contendo os containers de Login e Registro
- [x] Implementação da alternância entre Login e Registro em **1 clique** (sem reload de tela)
- [x] Formulário de Login:
  - [x] Campo de usuário aceitando exclusivamente e-mail válido
  - [x] Campo de senha protegido
  - [x] Botão visível de atalho para Registro
  - [x] Tratamento de erros e feedback visual
- [x] Formulário de Registro:
  - [x] Campos: Nome, E-mail, Senha e Confirmação de Senha
  - [x] Validação estrita: Nome aceita apenas letras (maiúsculas/minúsculas, espaços e acentos), bloqueando números e símbolos
  - [x] Validação de e-mail e correspondência obrigatória das duas senhas
  - [x] Bloqueio de avanço com campos incompletos ou inválidos
- [x] Fluxo de Verificação de E-mail:
  - [x] Transição suave para a etapa de confirmação de código
  - [x] Input aceitando exclusivamente dígitos numéricos (com bloqueio imediato de letras)
  - [x] Disparo de notificação Toast com código simulado gerado
  - [x] Botão de confirmação com validação
  - [x] Redirecionamento automático para a tela de Login com mensagem de sucesso

---

## 📊 Fase 4: Dashboard Analítico (`dashboard.html` e `js/dashboard.js`)
- [x] Estrutura semântica do `dashboard.html` com Navbar, Sidebar/Menu e Grid de Cards e Gráficos em tema Dark Slate
- [x] Integração do Chart.js via CDN com tipografia clara `#CBD5E1` e eixos ajustados para tema escuro
- [x] **Painel de Status das Tarefas (Funil do Kanban):**
  - [x] Gráfico de Rosca (Donut): "A Fazer" (Laranja Quente `#F97316`), "Em Andamento" (Azul Royal `#3B82F6`) e "Concluídas" (Verde Esmeralda `#10B981`)
  - [x] Card de destaque numérico: "Total de tarefas pendentes na semana" com borda e gradiente da Arara
- [x] **Painel de Carga por Disciplina/Tag:**
  - [x] Gráfico de Barras Horizontal com tarefas por tag (Matemática: 12, História: 3, Algoritmos: 9, Banco de Dados: 7, Eng. Software: 5) na paleta da Arara
- [x] **Painel de Prazos e Entregas (Saúde das Entregas):**
  - [x] Indicador visual tipo velocímetro / semicírculo gauge (86% no prazo em Verde Esmeralda vs. 14% atrasos em Laranja)
  - [x] Lista/Cards de gargalos da semana e prazos iminentes no tema Dark Slate com contraste total
- [x] **Painel de Tendência Temporal / Histórico:**
  - [x] Gráfico de linha mostrando ritmo de conclusão de tarefas em Verde Esmeralda e Azul Royal
- [x] Botão de Logout com retorno suave ao `index.html`
- [x] Rodapé padrão discreto (`.app-footer`) com versão do sistema e links de suporte em `index.html` e `dashboard.html`

---

## 👤 Fase 5: Modal de Perfil do Usuário (`dashboard.html`, `css/style.css` e `js/dashboard.js`)
- [x] Abertura do modal ao clicar no badge/ícone/nome do usuário no Header
- [x] Estrutura semântica e acessível de Modal Dialog (`role="dialog"`, `aria-modal="true"`)
- [x] Alteração de foto de perfil:
  - [x] Upload de foto local via `FileReader` (Base64) com suporte a PNG, JPG e WEBP
  - [x] Proteção e validação de tamanho de arquivo (máximo 2MB)
  - [x] Opção de remoção de foto com retorno automático para as iniciais
  - [x] Avatares rápidos/presets temáticos com a paleta da Arara e Gaio (🦜, 🎓, 💻, 🚀, 🔬, ⭐)
- [x] Alteração e validação de nome de exibição em tempo real
- [x] Armazenamento temporário no navegador (`sessionStorage` e `localStorage` sincronizados)
- [x] Atualização dinâmica e instantânea do Header sem reload de página
- [x] Feedback com notificações Toast de sucesso e alerta
- [x] Suporte a fechamento via backdrop, tecla Escape ou botões Cancelar/Fechar

---

## 📱 Fase 6: Testes de Responsividade e Validações Finais
- [x] Teste em dispositivos móveis (360px - 480px)
- [x] Teste em tablets (768px - 1024px)
- [x] Teste em desktops (> 1200px)
- [x] Teste de todos os fluxos de validação de formulário
- [x] Finalização e entrega

---

## ⚡ Fase 7: Telemetria de Aplicações e Monitoramento de Infraestrutura (`dashboard.html`, `css/style.css` e `js/dashboard.js`)
- [x] Navegação por abas de visualização no Header (Telemetria & Infra vs. Fluxo Kanban)
- [x] Gráfico dinâmico de uso de Memória RAM e CPU com Chart.js (gradientes neon ciano e roxo no estilo Drivy)
- [x] Filtro de tempo interativo:
  - [x] Dia (Últimas 24 horas - amostragem hora a hora)
  - [x] Semana (Últimos 7 dias)
  - [x] Mês (Últimos 30 dias / 4 semanas)
  - [x] Ano (Últimos 12 meses)
- [x] Cálculo dinâmico e exibição de métricas essenciais por aplicação e período:
  - [x] Máximo de CPU e Memória RAM
  - [x] Mínimo de CPU e Memória RAM
  - [x] Média de CPU e Memória RAM
- [x] Seletor de aplicações monitoradas:
  - [x] Todas as Aplicações (Visão Consolidada do Cluster)
  - [x] Gaio Core API (FastAPI / Python)
  - [x] PostgreSQL Database Cluster
  - [x] Gaio Auth & SSO Service
  - [x] Frontend Web Server (Node.js)
  - [x] Worker Jobs & Celery Queue
- [x] Painel de Hardware em Tempo Real inspirado no estilo Drivy:
  - [x] Tacômetros circulares com agulhas neon e rotação dinâmica (CPU Atual e RAM Atual)
  - [x] Indicador vertical de saúde do servidor (98% Saudável)
  - [x] Termômetro de temperatura com indicador deslizante
  - [x] Métricas de Uptime (99.98%), Requisições por segundo e Usuários online
- [x] Tabela detalhada de serviços com barras de consumo instantâneo e botão de filtro rápido

---

## 🔌 Fase 8: Backend REST, Banco Histórico SQLite e Ingestão de APIs Externas (`backend/` e `js/api.js`)
- [x] Estruturação do backend em **Node.js + Express** (`backend/server.js`, `package.json`, `.env.example`, `.gitignore`)
- [x] Persistência histórica local com **SQLite nativo (`node:sqlite`)** em `backend/db/database.js`:
  - [x] Tabelas `users`, `verification_codes`, `sessions`, `applications`, `telemetry_samples`, `kanban_tasks` e `ingestion_logs`
  - [x] Seed histórico automático (`backend/db/seed.js`) cobrindo **Dia (24h)**, **Semana (7d)**, **Mês (30d)** e **Ano (12m)** + conta demo (`aluno@ueg.br` / `123456`)
- [x] Arquitetura de **Adapters** (`backend/adapters/`) desacoplada para facilitar a troca futura pelas APIs do Gaio:
  - [x] `PublicApisAdapter` consumindo APIs públicas reais da internet (**JSONPlaceholder**, **DummyJSON**, **Open-Meteo**) + métricas reais do Host OS (`os`/`process`) com fallback offline seguro
  - [x] `GaioApiAdapter` pronto com contratos normalizados para ativação via `DATA_PROVIDER=gaio` no `.env`
- [x] Motor de **Ingestão de Dados** (`backend/services/ingestionService.js` e `backend/routes/ingestionRoutes.js`):
  - [x] Ingestão inicial ao subir o servidor + agendamento periódico configurável
  - [x] Sincronização manual sob demanda via `POST /api/ingest/sync`
  - [x] Rotas de **ingestão direta via JSON** (`POST /api/ingest/telemetry` e `POST /api/ingest/kanban`)
  - [x] Auditoria completa das ingestões (`GET /api/ingest/logs`) exibida em tabela no Dashboard
- [x] Rotas REST de **Autenticação e Perfil** (`backend/routes/authRoutes.js`, `backend/services/authService.js`):
  - [x] Cadastro com validação de código numérico de 6 dígitos persistido no SQLite
  - [x] Senhas protegidas com `crypto.scrypt` + autenticação via Bearer Token (`authMiddleware.js`)
  - [x] Leitura e atualização de perfil (nome e foto/avatar) via `GET/PUT /api/profile`
- [x] Rotas REST de **Telemetria e Kanban** (`telemetryRoutes.js`, `kanbanRoutes.js`):
  - [x] Métricas agregadas de **Máximo, Mínimo e Média** para **CPU**, **Memória RAM** e **Número de Usuários** por período (`dia`, `semana`, `mes`, `ano`) e por aplicação
  - [x] Endpoint de tempo real (`GET /api/telemetry/realtime`) alimentando tacômetros, temperatura, uptime, requisições/s e usuários ativos
  - [x] Resumo e tarefas do Kanban (`GET /api/kanban/summary` e `GET /api/kanban/tasks`) alimentados por JSONPlaceholder
- [x] Integração completa do Frontend (`js/api.js`, `js/auth.js`, `js/dashboard.js`, `index.html`, `dashboard.html`, `css/style.css`):
  - [x] Cliente HTTP centralizado (`js/api.js`) com suporte a Bearer Token
  - [x] Card de estatísticas de **Número de Usuários (Mínimo / Média / Máximo)** + opção **Usuários** no gráfico de telemetria
  - [x] Botões **🔄 Ingerir APIs Agora** e **🔄 Sincronizar Kanban** + painel de **Logs de Ingestão**
  - [x] Testes automatizados ponta a ponta validando todos os endpoints REST, ingestão ao vivo e persistência no SQLite

---

## 🏛️ Fase 9: Integração com o EMA (`emma.gestorgaio.com.br`)
- [x] Variáveis de ambiente seguras exclusivamente no servidor (`EMA_API_URL`, `EMA_API_TOKEN` / alias `PAPAGAIO_TOKEN`, `EMA_TIMEOUT_MS`) em `backend/config/env.js` e `.env.example`
- [x] Tabelas SQLite idempotentes (`ema_summary_history`, `ema_aprovadas`, `ema_encerradas`) em `backend/db/database.js`
- [x] Adapter `backend/adapters/emaApiAdapter.js` para as 3 portas GET (`/resumo`, `/aprovadas`, `/encerradas`) com `Authorization: Bearer`, paginação automática (`size=500`) e tratamento de `400`, `401`, `429` (`Retry-After`) e `503`
- [x] Serviço analítico `backend/services/emaService.js` com snapshots históricos de evolução, série mensal, tempo até aprovação (`TI` vs `TCC`), taxa de aprovação, distribuição das notas das recusadas (`< 4,0`) e ingestão manual JSON
- [x] Rotas REST `backend/routes/emaRoutes.js` (`/api/ema/dashboard`, `/resumo`, `/history`, `/aprovadas`, `/encerradas`, `/sync`), `POST /api/ingest/ema`, indicadores no `/api/health` e coleta periódica agendada em `backend/server.js`
- [x] Nova aba **EMA (Demandas)** no Dashboard (`dashboard.html`, `js/api.js`, `js/dashboard.js`, `css/style.css`) com 6 cards de situação, 4 gráficos Chart.js e tabelas filtráveis de aprovadas e encerradas
- [x] Testes automatizados ponta a ponta validando paginação, `400`/`401`/`429`/`503`, persistência SQLite, métricas e rotas REST

---

## 🐦 Fase 10: Integração com o Sabiá (`sabia.gestorgaio.com.br` — Contrato 1.0.0)
- [x] Variáveis de ambiente seguras exclusivamente no servidor (`SABIA_API_URL`, `SABIA_PAPAGAIO_TOKEN`, `SABIA_TIMEOUT_MS`) em `backend/config/env.js` e `.env.example`
- [x] Tabelas SQLite `sabia_health_checks` e `sabia_metrics_snapshots` com índice único `UNIQUE(aplicacao, coletado_em)` para deduplicação de coletas em cache
- [x] Adapter `backend/adapters/sabiaApiAdapter.js` para `/api/v1/saude`, `/api/v1/versao` (públicos) e `/api/v1/papagaio/metricas` (`Authorization: Bearer`), com timeout de 10s e retentativa progressiva em `503`/rede
- [x] Serviço `backend/services/sabiaService.js` com preservação da última coleta válida em `401`/`503` (sem zerar dados), detecção de reinício da JVM via `http.inicio_processo`, cálculo de processamento interno médio apenas entre coletas consecutivas da mesma JVM e ingestão manual `POST /api/ingest/sabia`
- [x] Rotas REST `backend/routes/sabiaRoutes.js` (`/api/sabia/dashboard`, `/health`, `/history`, `/sync`), indicadores no `/api/health` e coleta periódica de 5 min em `backend/server.js`
- [x] Nova aba **Sabiá (Acervo)** no Dashboard (`dashboard.html`, `js/api.js`, `js/dashboard.js`, `css/style.css`) exibindo saúde, versão/revisão, latência fim a fim, contas/sessões/acervo, janelas móveis 24h/30d, importações, armazenamento lógico/objetos, operações R2 (modo `s3`) e HTTP da JVM
- [x] Testes automatizados cobrindo deduplicação, reinício de JVM, retentativa progressiva em `503`, preservação em `401`/`503` e todas as rotas `/api/sabia/*`

---

## 🎨 Fase 11: Identidade Visual Oficial do Ecossistema GAIO (`identidade-visual`)
- [x] Importação dos arquivos oficiais da marca em `assets/` (`simbolo.svg`, `simbolo.png`, `logo.svg`, `logo.png`, `favicon.ico`, `favicon.png`, `apple-touch-icon.png`, `ficha.json`)
- [x] Novo tema unificado do ecossistema (`css/ecosystem-theme.css`) alinhado ao Sabiá/GAIO: Modo Claro (`#F5F5ED` / `#FFFEF9` / `#172620`) + Modo Escuro (`[data-tema="escuro"]`: `#14221E` / `#1D3028` / `#E8F1E9`) e paleta oficial PAPAGAIO (`#57831E`, `#37541F`, `#FDD177`, `#142D28`)
- [x] Controlador de tema claro/escuro (`js/theme.js`) com botão Lua/Sol no header de `index.html` e `dashboard.html`, persistido em `localStorage` (`papagaio_tema`)
- [x] Atualização de todas as paletas Chart.js (Telemetria, Kanban, EMA e Sabiá) e cores de tabelas em `js/dashboard.js` com re-estilização dinâmica ao alternar de tema

---

## 🔜 Próxima Fase (Integração Oficial com o Ecossistema Gaio, EMA & Sabiá em Produção)
- [x] Proxy backend e persistência SQLite (`gaio_users` + `gaio_users_history`) integrados ao **GAIO SSO Bridge** (`https://gestorgaio.com.br/api/sso/bridge/papagaio` com header `X-GAIO-KEY`) via `GET /api/gaio/users`, `GET|POST /api/gaio/users/sync` e `POST /api/ingest/gaio-users`
- [x] Exibição da lista de todos os nomes (`"nome"`) dos usuários abaixo do gráfico de consumo de memória/CPU no `dashboard.html`
- [x] Integração oficial com o **GAIO SSO Bridge** (`https://gestorgaio.com.br/api/sso/bridge/papagaio` com header `X-GAIO-KEY`) em `gaioApiAdapter.js`, `ingestionService.js`, `kanbanService.js` e `gaioRoutes.js`, com migrações idempotentes em `kanban_tasks`, histórico em `gaio_tasks_history`, ingestão manual `POST /api/ingest/gaio-tasks` e explorador de tarefas com filtros por projeto/status/busca na aba **Fluxo Kanban**
- [x] Documentação consolidada (`context.md`, `README.md`, `Checklist.md`) e backlog de tasks Kanban da integração exportado em `tasks_gaio_integracao.txt`
- [ ] Configurar `SABIA_PAPAGAIO_TOKEN` no `.env` do servidor assim que a equipe do Sabiá publicar o secret e compartilhar o token
- [ ] Configurar `EMA_API_TOKEN` (ou `PAPAGAIO_TOKEN`) no `.env` do servidor assim que a equipe do EMA publicar a versão em produção e emitir o token
- [ ] Configurar `GAIO_SESSION_COOKIE` / `GAIO_API_TOKEN` no `.env` (quando autenticando diretamente o backend no endpoint admin de usuários) e expandir painel de histórico temporal
- [ ] Conectar rotas oficiais de telemetria (CPU/RAM/Uptime) em `backend/adapters/gaioApiAdapter.js` quando disponibilizadas pelo Gaio
- [ ] (Opcional) Migrar persistência de SQLite local para PostgreSQL de produção

