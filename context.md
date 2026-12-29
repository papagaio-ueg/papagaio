# Contexto do Projeto: PAPAGaio 🦜

## 1. Visão Geral
O **PAPAGaio** é uma plataforma de inteligência analítica e dashboard educacional integrada ao ecossistema **Gaio** da UEG (Universidade Estadual de Goiás). O objetivo principal é consolidar, monitorar e apresentar de forma visual e intuitiva métricas essenciais de produtividade, gestão de tarefas no Kanban e saúde das entregas para os usuários.

---

## 2. Tecnologias e Decisões de Arquitetura
* **Front-end:**
  * **HTML5:** Marcação semântica das páginas para acessibilidade, clareza estrutural e SEO.
  * **CSS3:** Estilização moderna (CSS Variables, Flexbox, CSS Grid), layout fluido e responsividade total (*mobile-first*, tablets e desktops).
  * **JavaScript (Vanilla) + Cliente HTTP (`js/api.js`):** Comunicação centralizada com a API REST `/api/*` via `fetch`, autenticação por Bearer Token e fallback local transparente.
  * **Biblioteca de Gráficos:** **Chart.js (CDN)** para renderização de gráficos responsivos, interativos e com animações fluidas (Rosca, Barras Horizontais, Linhas e Medidores).
* **Back-end e Persistência:**
  * **Node.js (v26+) + Express:** Servidor unificado na porta `3000` que serve tanto as rotas REST (`/api/*`) quanto os arquivos estáticos do front-end.
  * **SQLite Local (`node:sqlite` nativo):** Banco relacional leve em `data/papagaio.db` (com WAL, índices temporais e migrações idempotentes via `ensureColumn`) armazenando histórico de métricas por dia/semana/mês/ano (`telemetry_samples`), aplicações (`applications`), tarefas do Kanban expandidas (`kanban_tasks` com `raw_status`, `progress`, `valor`, `custo`, `complexity`, `project_id`, `project_name`), snapshots históricos de tarefas (`gaio_tasks_history`), usuários e histórico do Gaio (`gaio_users`, `gaio_users_history`), dados e snapshots históricos do EMA (`ema_summary_history`, `ema_aprovadas`, `ema_encerradas`), usuários/sessões/verificação do app (`users`, `sessions`, `verification_codes`) e logs de auditoria de ingestão (`ingestion_logs`) — com schema pronto para migração futura para PostgreSQL.
  * **Segurança de Autenticação:** Senhas com hash `crypto.scrypt` + salt aleatório, tokens de sessão Bearer (expiração de 7 dias) e códigos de verificação de 6 dígitos armazenados no banco com expiração de 15 minutos.
  * **Arquitetura de Adapters (`backend/adapters/`):**
    * **`publicApisAdapter.js` (Ativo via `DATA_PROVIDER=public`):** Consome APIs públicas reais da internet (**JSONPlaceholder**, **DummyJSON**, **Open-Meteo**) e métricas reais do sistema operacional (`os` / `process`) para validar telemetria e fallback ponta a ponta.
    * **`gaioApiAdapter.js` (Integração ativa com GAIO Bridge + contrato de telemetria para `DATA_PROVIDER=gaio`):** Já integrado oficialmente ao **GAIO SSO Bridge** (`GAIO_BRIDGE_URL=https://gestorgaio.com.br/api/sso/bridge/papagaio` com header `X-GAIO-KEY` via `GAIO_SSO_KEY`) para ingestão e normalização das tarefas reais e dos usuários responsáveis (`GAIO_USERS_API_URL` apontando para o mesmo bridge). O contrato de telemetria (`GAIO_API_URL`) segue pronto para plugar as rotas oficiais de CPU/RAM/Uptime assim que disponibilizadas.
    * **`emaApiAdapter.js` (Integração pronta com o EMA — somente leitura):** Consome as 3 portas GET do EMA em `EMA_API_URL` (`https://emma.gestorgaio.com.br/api/integracao/papagaio/{resumo,aprovadas,encerradas}`) autenticando via `Authorization: Bearer <EMA_API_TOKEN>` (também aceita `PAPAGAIO_TOKEN` no `.env`). O token fica estritamente no servidor (nunca no navegador nem no repositório). Faz paginação automática (`page=0..totalPages-1`, `size=500`) e trata códigos `400`, `401`, `429` (com `Retry-After`) e `503`.
    * **`sabiaApiAdapter.js` (Integração ativa com o Sabiá — Contrato 1.0.0):** Consome as 3 rotas GET oficiais em `SABIA_API_URL` (`https://sabia.gestorgaio.com.br`): `/api/v1/saude` e `/api/v1/versao` (públicos) e `/api/v1/papagaio/metricas` com `Authorization: Bearer <SABIA_PAPAGAIO_TOKEN>` exclusivamente no servidor. Implementa timeout de 10s, retentativa progressiva em `503`/rede, deduplicação por `(aplicacao, coletado_em)` em `sabia_metrics_snapshots`, preservação da última coleta válida em `401`/`503` (sem zerar) e detecção de reinício de JVM por `http.inicio_processo`.
  * **Motor de Ingestão de Dados (`backend/services/ingestionService.js`):** Suporta sincronização sob demanda (`POST /api/ingest/sync`), agendamento automático periódico (`INGEST_INTERVAL_SECONDS`, padrão 5 min, incluindo coleta do EMA e Sabiá) e **ingestão direta de JSON via rota** (`POST /api/ingest/telemetry`, `POST /api/ingest/kanban`, `POST /api/ingest/gaio-users`, `POST /api/ingest/gaio-tasks`, `POST /api/ingest/ema` e `POST /api/ingest/sabia`), registrando cada execução na tabela `ingestion_logs`.
* **Identidade Visual Oficial (Ecossistema GAIO — PAPAGAIO):**
  * **Marca Oficial (`assets/ficha.json`, `simbolo.svg`, `logo.svg`, `favicon.ico`, `apple-touch-icon.png`):** Símbolo do papagaio com gráfico de barras na asa — *"PAPA + GAIO: Painel Analítico de Performance e Acompanhamento + Gestão Ágil Integrada de Operações"*.
  * **Paleta Oficial PAPAGAIO:** Verde Principal `#57831E`, Verde Profundo `#37541F`, Apoio Dourado `#FDD177`, Creme `#FFF9ED`, Sálvia `#2B845E`, Texto Secundário `#52655D` e Cabeçalho Floresta `#142D28`.
  * **Modo Claro (Padrão do Ecossistema):** Fundo `#F5F5ED`, Cards `#FFFEF9`, Superfícies sutis `#F2F5EC`, Texto `#172620`, Legendas `#506059` e Bordas `#D8DFD4` (alinhado ao Sabiá/GAIO).
  * **Modo Escuro (`[data-tema="escuro"]` via `js/theme.js` + `css/ecosystem-theme.css`):** Fundo `#14221E`, Cards `#1D3028`, Texto `#E8F1E9`, Bordas `#40564A` e alternador Lua/Sol com re-renderização dinâmica de todos os gráficos Chart.js.
  * **Tipografia:** `"Aptos", "Segoe UI", "Inter", system-ui, sans-serif`.
* **Simulação de E-mail:** Notificação Toast escura moderna com borda azul royal e código numérico de 6 dígitos em badge estilizado.
* **Simplificação de Escopo:** Conforme alinhamento prévio com o usuário, a divisão por cargos (Aluno vs. Professor) foi removida, mantendo uma visão unificada e rica focada no fluxo completo do usuário.

---

## 3. Arquitetura de Telas e Regras de Negócio

### 3.1. Autenticação (`index.html` e `js/auth.js`)
* **Ponto de Entrada:** A aplicação inicia obrigatoriamente na tela de **Login**.
* **Unificação Login ⇄ Registro:**
  * Ambos os formulários coexistem na mesma página (`index.html`).
  * A alternância entre Login e Registro ocorre em **1 único clique**, substituindo apenas o formulário visível via JavaScript com transição suave, sem recarregar a tela.
* **Formulário de Login:**
  * Campo de e-mail (validação estrita de formato de e-mail).
  * Campo de senha com controle de visibilidade.
  * Botão visível para alternar para o formulário de Registro.
* **Formulário de Registro:**
  * Campos: Nome Completo, E-mail, Senha e Confirmação de Senha.
  * Validação de caracteres:
    * **Nome:** Aceita exclusivamente letras maiúsculas e minúsculas (incluindo espaços e acentuação gráfica). Bloqueia números e caracteres especiais.
    * **E-mail:** Formato válido de e-mail.
    * **Senhas:** Devem coincidir e possuir preenchimento completo.
  * Bloqueio estrito de avanço se qualquer campo estiver incompleto ou inválido.
* **Fluxo de Verificação por E-mail:**
  1. Após o envio válido do formulário de registro, a interface avança para a etapa de verificação.
  2. Um código numérico de 6 dígitos é gerado e exibido via notificação (Toast).
  3. Campo de entrada exclusivo para números (`input type="text"` com filtro numérico estrito).
  4. Botão "Confirmar": ao bater com o código enviado, o usuário é cadastrado com sucesso.
  5. Redirecionamento automático e imediato para a tela/formulário de Login com mensagem de sucesso.

---

## 3.2. Dashboard Analítico Unificado (`dashboard.html` e `js/dashboard.js`)
O dashboard do PAPAGaio consolida os dados operacionais do Kanban e do Gaio:

1. **Painel de Status das Tarefas (O "Funil" do Kanban):**
   * Gráfico de Rosca (Donut):
     * *A Fazer* (Laranja Quente `#F97316`)
     * *Em Andamento* (Azul Royal `#3B82F6`)
     * *Concluídas* (Verde Esmeralda `#10B981`)
   * Métrica em destaque (Card numérico de alto impacto com borda e gradiente da Arara): **"Total de tarefas pendentes na semana"**.

2. **Painel de Carga por Projeto / Disciplina (Gráfico de Barras Horizontal):**
   * Mapeamento do esforço e volume de tarefas registradas por projeto/etiqueta do Gaio.
   * Apresenta o top projetos por volume de tarefas (com fallback para disciplinas) utilizando a paleta da Arara (Azul Royal, Verde Esmeralda, Laranja e Azul Claro).

3. **Painel de Prazos e Entregas (Saúde das Entregas):**
   * Indicador visual de velocímetro de saúde das entregas (% no prazo em Verde Esmeralda vs. % com atraso em Laranja).
   * Identificação dos gargalos e prazos da semana com cards contrastantes no tema Dark Slate (100% de legibilidade).

4. **Painel de Histórico e Linha do Tempo de Produtividade:**
   * Gráfico de evolução temporal de conclusão de tarefas em Verde Esmeralda e Azul Royal ao longo do período, alimentado dinamicamente pela rota `GET /api/kanban/summary`.

5. **Explorador de Tarefas GAIO (SSO Bridge — Visão Fluxo Kanban):**
   * Integrado via backend ao endpoint `https://gestorgaio.com.br/api/sso/bridge/papagaio` (header `X-GAIO-KEY`) com persistência em `kanban_tasks` e histórico de snapshots em `gaio_tasks_history`.
   * Exibe resumo com **Progresso Médio**, **Valor Total**, **Projetos** e **Snapshots no Histórico**, distribuição por status bruto do Gaio e tabela pesquisável com filtros por **Projeto**, **Status** e **Título/Responsável**.

6. **Painel de Telemetria, Usuários e Ingestão de Dados (Visão Telemetria & Infra):**
   * Filtro por aplicação (`Todas`, `Gaio Core API`, `PostgreSQL DB`, `Gaio Auth & SSO`, `Frontend Web`, `Worker Jobs`) e por período histórico (**Dia / 24h**, **Semana / 7d**, **Mês / 30d**, **Ano / 12m**).
   * Estatísticas dinâmicas de **Mínimo, Média e Máximo** para **CPU (%)**, **Memória RAM (GB e %)** e **Número de Usuários**, além de **Uptime**, **Requisições/s**, temperatura e mostradores em tempo real (polling via `GET /api/telemetry/realtime`).
   * **Lista de Usuários da API Gaio (abaixo do gráfico de consumo de memória/CPU):** Consumo intermediado pelo backend (`GET /api/gaio/users`, `GET|POST /api/gaio/users/sync`, `POST /api/ingest/gaio-users`) a partir de `https://gestorgaio.com.br/api/sso/bridge/papagaio` (com header `X-GAIO-KEY`), extraindo e persistindo os usuários únicos (`usuarioResponsavel` -> `nome` e `email`) na tabela `gaio_users` e snapshots em `gaio_users_history` no SQLite.
   * Botão de ingestão imediata (`POST /api/ingest/sync`) e tabela de auditoria em tempo real (`GET /api/ingest/logs`) exibindo endpoints consumidos, status, latência em ms e registros ingeridos.

7. **Painel Analítico do EMA (Visão `EMA (Demandas)`):**
   * Consome as 3 portas somente leitura do EMA via backend (`/api/ema/*`), sem expor dados pessoais de candidatos/avaliadores e mantendo o token `EMA_API_TOKEN` / `PAPAGAIO_TOKEN` exclusivamente no `.env` do servidor.
   * **Cards de Resumo (6 situações):** `Aguardando Análise`, `Em Análise`, `Em Diligência`, `Aprovadas`, `Recusadas` e `Apagadas`, acompanhados de indicadores derivados (Total de Demandas, Taxa de Aprovação, Tempo Médio e Mediana até Aprovação por `TI`/`TCC`, Nota Média das Recusadas e quantidade de snapshots históricos).
   * **Gráficos Analíticos (Chart.js):** Distribuição atual por situação (Doughnut), evolução histórica da fila (`aguardandoAnalise`, `emAnalise`, `emDiligencia`) a partir de `ema_summary_history`, série mensal de aprovações/recusas/cancelamentos e distribuição das notas das recusadas (`< 4,0`).
   * **Tabelas Filtráveis:** Lista de demandas aprovadas (filtros por natureza `TI`/`TCC` e busca por nome/ID, exibindo tempo até aprovação) e lista de demandas encerradas (filtros por `REPROVADA`/`CANCELADA` e natureza, com ID do registro e nota quando recusada).

8. **Monitoramento do Sabiá (Visão `Sabiá (Acervo)`):**
   * Consome `/api/v1/saude` e `/api/v1/versao` (públicos) e `/api/v1/papagaio/metricas` (via `SABIA_PAPAGAIO_TOKEN` no `.env` do servidor) seguindo o contrato de monitoramento 1.0.0.
   * Exibe saúde, versão/revisão, latência fim a fim medida pelo Papagaio, 8 cards de totais (contas, sessões válidas com aviso de não-presença online, acervo, projetos e vínculos), tabela comparativa das janelas móveis de 24h e 30d (nunca somadas entre snapshots), importações por estado, HTTP da JVM com detecção de reinício (`http.inicio_processo`), gráfico de latência fim a fim vs processamento interno médio (Δ mesma JVM), armazenamento lógico/objetos/deduplicação e operações R2 (quando `modo === 's3'`).
   * Em erros `401`/`503`/rede, preserva a última coleta válida sem zerar indicadores, exibindo aviso de coleta desatualizada com horário.

9. **Perfil Customizável e Rodapé Padrão:**
   * Modal de perfil no header (`GET/PUT /api/profile`) com alteração de nome de exibição, upload de foto (PNG/JPG/WEBP até 2MB) e avatares preset.
   * Rodapé discreto (`.app-footer`) presente no `index.html` e `dashboard.html` com versão do sistema e links de suporte.

---

## 3.3. Contratos da API REST (`/api/*`)
* **Saúde:** `GET /api/health`
* **Autenticação & Perfil:** `POST /api/auth/register/start`, `POST /api/auth/register/resend`, `POST /api/auth/register/confirm`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/profile`, `PUT /api/profile`
* **Telemetria Histórica e Tempo Real:** `GET /api/telemetry/applications`, `GET /api/telemetry/metrics?app=<id>&period=<dia|semana|mes|ano>`, `GET /api/telemetry/realtime?app=<id>`
* **Usuários & Tarefas Gaio (via Backend):**
  * `GET /api/gaio/users`, `GET|POST /api/gaio/users/sync`, `GET /api/gaio/users/history`
  * `GET /api/gaio/tasks` (filtros: `status`, `rawStatus`, `project`/`tag`, `assignee`, `search`, `limit`), `GET|POST /api/gaio/tasks/sync`, `GET /api/gaio/tasks/history`
* **EMA (Portas do Papagaio no EMA via Backend):**
  * `GET /api/ema/dashboard` (consolidado: resumo, histórico, séries mensais, tempo até aprovação e notas), `GET /api/ema/resumo`, `GET /api/ema/history`
  * `GET /api/ema/aprovadas` (filtros: `natureza`, `search`, `limit`), `GET /api/ema/encerradas` (filtros: `encerramento`, `natureza`, `limit`)
  * `GET|POST /api/ema/sync` (sincronização ao vivo paginada)
* **Sabiá (Contrato de Monitoramento 1.0.0 via Backend):**
  * `GET /api/sabia/dashboard` (saúde, versão/revisão, métricas, séries JVM, latência fim a fim e estado stale)
  * `GET /api/sabia/health` (`?live=1` para sondagem ao vivo sem credencial), `GET /api/sabia/history`, `GET|POST /api/sabia/sync`
* **Kanban:** `GET /api/kanban/summary`, `GET /api/kanban/tasks` (filtros: `status`, `rawStatus`, `project`/`tag`, `assignee`, `search`, `limit`)
* **Ingestão de Dados & Adapters:** `POST /api/ingest/sync`, `POST /api/ingest/telemetry`, `POST /api/ingest/kanban`, `POST /api/ingest/gaio-users`, `POST /api/ingest/gaio-tasks`, `POST /api/ingest/ema`, `POST /api/ingest/sabia`, `GET /api/ingest/logs`, `GET /api/ingest/adapters`

---

## 4. Estrutura de Arquivos do Repositório
```text
papagaio/
├── backend/
│   ├── adapters/
│   │   ├── index.js               # Seleção dinâmica entre PublicApisAdapter e GaioApiAdapter
│   │   ├── publicApisAdapter.js   # Consumo de APIs públicas reais (JSONPlaceholder, DummyJSON, Open-Meteo + OS)
│   │   ├── gaioApiAdapter.js      # Integração GAIO SSO Bridge (tarefas), Usuários Gaio e contrato de telemetria
│   │   ├── emaApiAdapter.js       # Integração somente leitura com o EMA (resumo, aprovadas e encerradas paginadas)
│   │   └── sabiaApiAdapter.js     # Integração de monitoramento 1.0.0 com o Sabiá (saúde, versão e métricas)
│   ├── config/
│   │   └── env.js                 # Variáveis de ambiente (.env) e configurações globais
│   ├── db/
│   │   ├── database.js            # Conexão SQLite nativo (node:sqlite), schema e migrações idempotentes
│   │   └── seed.js                # Seed histórico (12 meses) e conta demo (aluno@ueg.br)
│   ├── middleware/
│   │   └── authMiddleware.js      # Validação de Bearer Token
│   ├── routes/
│   │   ├── authRoutes.js          # Rotas de autenticação e perfil
│   │   ├── emaRoutes.js           # Rotas do EMA (dashboard, resumo, histórico, aprovadas, encerradas e sync)
│   │   ├── sabiaRoutes.js         # Rotas do Sabiá (dashboard, saúde pública, histórico e sync)
│   │   ├── gaioRoutes.js          # Rotas de usuários e tarefas do Gaio (SSO Bridge + históricos)
│   │   ├── telemetryRoutes.js     # Rotas de telemetria histórica e tempo real
│   │   ├── kanbanRoutes.js        # Rotas do resumo e tarefas do Kanban com filtros avançados
│   │   └── ingestionRoutes.js     # Rotas de sincronização externa, ingestão JSON direta e logs
│   ├── services/
│   │   ├── authService.js         # Regras de cadastro, scrypt, sessões e perfil
│   │   ├── emaService.js          # Persistência SQLite do EMA, snapshots históricos e métricas analíticas
│   │   ├── sabiaService.js        # Persistência deduplicada do Sabiá, séries JVM e preservação em 401/503
│   │   ├── gaioUsersService.js    # Sincronização, persistência SQLite e histórico de usuários Gaio
│   │   ├── ingestionService.js    # Pipeline de ingestão (telemetria, Kanban, GAIO Bridge) e auditoria
│   │   ├── telemetryService.js    # Agregações históricas (dia/semana/mês/ano) e min/média/máx
│   │   └── kanbanService.js       # Cálculos de KPIs, funil, projetos, gargalos, linha do tempo e snapshots
│   └── server.js                  # Servidor Express (API REST + Frontend estático + agendamento)
├── assets/                        # Logotipos e Favicon PNG/SVG de alta resolução
├── css/
│   └── style.css                  # Folha de estilo unificada (Tema Dark Slate Arara + Drivy)
├── js/
│   ├── api.js                     # Cliente HTTP centralizado para comunicação com /api/*
│   ├── auth.js                    # Lógica de autenticação integrada ao backend (com fallback local)
│   └── dashboard.js               # Dashboard analítico (Telemetria, Usuários, Tarefas GAIO, EMA, Sabiá e Kanban)
├── dashboard.html                 # Visão analítica pós-login em tema Dark Slate
├── index.html                     # Ponto de entrada (Login, Registro e Verificação de E-mail)
├── .env.example                   # Modelo de configuração de ambiente, DATA_PROVIDER e credenciais Gaio
├── .gitignore                     # Ignora node_modules/, .env e data/*.db
├── package.json                   # Dependências Express/CORS/dotenv e scripts start/dev
├── context.md                     # Especificação e arquitetura completa do projeto
├── Checklist.md                   # Acompanhamento detalhado das etapas e entregas
├── tasks_gaio_integracao.txt      # Backlog de tasks Kanban da integração para preenchimento no Gaio
└── README.md                      # Apresentação geral e instruções de execução
```

---

## 5. Repositório Oficial
* **GitHub:** [https://github.com/papagaio-ueg/papagaio/](https://github.com/papagaio-ueg/papagaio/)
