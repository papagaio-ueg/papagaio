# PAPAGaio 🦜

Plataforma de inteligência analítica, telemetria de infraestrutura e dashboard Kanban integrada ao ecossistema **Gaio** (UEG — Universidade Estadual de Goiás).

---

## 🛠️ Tecnologias Utilizadas

* **Front-end:** HTML5 semântico, CSS3 (Design System com CSS Variables, Flexbox, Grid e responsividade *mobile-first*), JavaScript (Vanilla) com cliente HTTP centralizado (`js/api.js`) e **Chart.js** via CDN.
* **Back-end:** Node.js (v22+ / testado em v26) + Express servindo a API REST (`/api/*`) e os arquivos estáticos do frontend na porta `3000`.
* **Persistência:** **SQLite nativo (`node:sqlite`)** em `data/papagaio.db` com modo WAL, índices temporais e migrações idempotentes (sem necessidade de subir banco externo).
* **Identidade Visual:** **Design System Oficial do Ecossistema GAIO** (`assets/simbolo.svg`, `assets/logo.svg`, `assets/ficha.json`) com **Modo Claro (padrão)** (`#F5F5ED` / `#FFFEF9` / `#172620`, cabeçalho floresta `#142D28`) e **Modo Escuro** (`[data-tema="escuro"]`: `#14221E` / `#1D3028` / `#E8F1E9`, alternável via botão Lua/Sol), usando a paleta oficial do **PAPAGAIO** (`#57831E` Verde Papagaio, `#37541F` Floresta e `#FDD177` Dourado de apoio).

---

## 🖥️ Telas e Regras de Negócio

### 1. Visão Geral (Main)
* **Telas Principais:** A aplicação possui duas telas principais:
  1. **Login / Registro** (`index.html`)
  2. **Dashboard** (`dashboard.html`)
* **Fluxo Inicial:** O sistema inicia obrigatoriamente na tela de **Login**.
* **Transição Login ⇄ Registro:**
  * Ocorrem na mesma página.
  * A troca entre formulários é feita em **1 clique**, alterando apenas o formulário visível via JavaScript, sem recarregar a tela.
* **Responsividade:** Todas as telas devem se adaptar a dispositivos móveis (smartphones) e redimensionar-se com fluidez para tablets e desktops.

---

### 2. Tela de Autenticação

#### 🔹 Login
* **Campos:**
  * **E-mail:** Aceita apenas formato válido de e-mail.
  * **Senha:** Campo de senha protegido.
* **Navegação:** Botão/link visível para alternar para a tela de **Registro**.

#### 🔹 Registro
* **Campos:**
  * **Nome:** Aceita apenas letras (maiúsculas e minúsculas).
  * **E-mail:** Aceita apenas formato válido de e-mail.
  * **Senha:** Campo para definição de senha.
  * **Confirmar Senha:** Validação de correspondência com o campo anterior.
* **Validação:** Todos os campos devem ser preenchidos antes de prosseguir.
* **Fluxo de Verificação por E-mail:**
  1. Após o envio do formulário, um código de verificação é enviado ao e-mail informado.
  2. A interface exibe uma etapa de confirmação com um campo de entrada numérico (*apenas dígitos*).
  3. Ao inserir o código correto e clicar em **Confirmar**, o cadastro é efetivado.
  4. O usuário é redirecionado automaticamente para o formulário de **Login**.

---

### 3. Dashboard Analítico Unificado (`dashboard.html`)
* **Telemetria & Infraestrutura:** Gráfico dinâmico de CPU, Memória RAM e Usuários com filtro por aplicação e período (**Dia / 24h**, **Semana / 7d**, **Mês / 30d**, **Ano / 12m**), métricas de **Mínimo, Média e Máximo**, mostradores em tempo real (tacômetros, temperatura, uptime e requisições/s) e tabela de **Logs de Ingestão**.
* **Lista de Usuários (API Gaio):** Exibição dos usuários consumidos via backend (`https://gestorgaio.com.br/api/sso/bridge/papagaio` com header `X-GAIO-KEY`), busca instantânea, contagem de tarefas/perfis e snapshots em histórico.
* **Fluxo Kanban & Explorador de Tarefas GAIO (SSO Bridge):** Funil de status (A Fazer, Em Andamento, Concluídas), gráfico de **Carga por Projeto / Disciplina**, velocímetro de **Saúde das Entregas**, linha do tempo de produtividade e explorador interativo das tarefas do **GAIO SSO Bridge** com filtros por projeto, status e busca por título/responsável.
* **Painel Analítico do EMA (`EMA (Demandas)`):** Integração somente leitura com `https://emma.gestorgaio.com.br/api/integracao/papagaio` (`/resumo`, `/aprovadas`, `/encerradas`), 6 cards de situação, evolução histórica da fila (`aguardandoAnalise`, `emAnalise`, `emDiligencia`) salva no SQLite, série mensal de aprovações/recusas/cancelamentos, tempo até aprovação (`TI` vs `TCC`), distribuição de notas das recusadas (`< 4,0`) e tabelas filtráveis.
* **Monitoramento do Sabiá (`Sabiá (Acervo)`):** Integração com o contrato de monitoramento 1.0.0 de `https://sabia.gestorgaio.com.br` (`/api/v1/saude`, `/api/v1/versao`, `/api/v1/papagaio/metricas`), exibindo saúde, versão/revisão, latência fim a fim medida pelo Papagaio, contas/sessões/acervo, janelas móveis de 24h e 30d (nunca somadas entre coletas), importações por estado, armazenamento lógico/objetos/deduplicação, operações R2 (quando `modo=s3`) e HTTP da JVM com detecção de reinício (`http.inicio_processo`).
* **Perfil & Rodapé Padrão:** Modal de edição de perfil (nome, foto até 2MB e avatares preset) sincronizado com `/api/profile` e rodapé institucional (`.app-footer`) com versão do sistema e suporte.

---

## 🚀 Como Rodar o Backend + Frontend (Full-Stack)

### Pré-requisitos
* **Node.js 22+** (testado com Node.js v26 e SQLite nativo `node:sqlite` — sem necessidade de subir banco externo).

### Executando localmente
```bash
npm install
npm start
```
Acesse no navegador: **http://localhost:3000**

* **Conta demo pré-cadastrada:** `aluno@ueg.br` / `123456` (ou cadastre uma conta nova na tela inicial).

### Principais Rotas REST da API (`/api/*`)
* `GET /api/health` — Saúde do servidor, provedor ativo e contagem de registros no SQLite.
* `POST /api/auth/register/start`, `/api/auth/register/resend`, `/api/auth/register/confirm`, `/api/auth/login`, `/api/auth/logout` — Autenticação com hash `scrypt` e token Bearer.
* `GET /api/profile` e `PUT /api/profile` — Leitura e atualização de perfil no SQLite.
* `GET /api/telemetry/applications` — Lista das aplicações monitoradas.
* `GET /api/telemetry/metrics?app=all&period=dia` — Séries históricas (`dia`, `semana`, `mes`, `ano`) com Mínimo, Média e Máximo de **CPU, RAM e Usuários**, além de Uptime e Requisições.
* `GET /api/telemetry/realtime?app=all` — Leitura instantânea para os mostradores em tempo real.
* `GET /api/gaio/users`, `GET|POST /api/gaio/users/sync`, `GET /api/gaio/users/history` — Usuários da API Gaio, sincronização e snapshots históricos (`gaio_users` / `gaio_users_history`).
* `GET /api/gaio/tasks`, `GET|POST /api/gaio/tasks/sync`, `GET /api/gaio/tasks/history` — Tarefas do **GAIO SSO Bridge**, sincronização e snapshots históricos (`kanban_tasks` / `gaio_tasks_history`).
* `GET /api/ema/dashboard`, `GET /api/ema/resumo`, `GET /api/ema/history`, `GET /api/ema/aprovadas`, `GET /api/ema/encerradas`, `GET|POST /api/ema/sync` — Integração somente leitura com o **EMA** (`https://emma.gestorgaio.com.br/api/integracao/papagaio`), histórico de snapshots, série mensal, tempo até aprovação e distribuição de notas.
* `GET /api/sabia/dashboard`, `GET /api/sabia/health`, `GET /api/sabia/history`, `GET|POST /api/sabia/sync` — Integração de monitoramento 1.0.0 com o **Sabiá** (`https://sabia.gestorgaio.com.br`), saúde/versão públicos, snapshots deduplicados por `(aplicacao, coletado_em)`, latência fim a fim e séries HTTP da JVM.
* `GET /api/kanban/summary` e `GET /api/kanban/tasks` — Resumo consolidado e tarefas do Kanban com filtros (`status`, `rawStatus`, `project`/`tag`, `assignee`, `search`, `limit`).
* `POST /api/ingest/sync` — Dispara ingestão ao vivo a partir das APIs externas configuradas.
* `POST /api/ingest/telemetry`, `POST /api/ingest/kanban`, `POST /api/ingest/gaio-users`, `POST /api/ingest/gaio-tasks`, `POST /api/ingest/ema` e `POST /api/ingest/sabia` — Rotas de **ingestão direta via JSON** (prontas para webhooks ou scripts).
* `GET /api/ingest/logs` e `GET /api/ingest/adapters` — Auditoria das últimas ingestões (endpoint, status, latência e quantidade de registros) e adapters disponíveis.

### Integração com as APIs do Gaio, EMA e Sabiá
O backend usa o padrão **Adapter** em `backend/adapters/`:
1. **Sabiá (Acervo Digital — Contrato 1.0.0):** Consome `SABIA_API_URL` (`https://sabia.gestorgaio.com.br`) nas 3 rotas GET oficiais: `/api/v1/saude` e `/api/v1/versao` (públicos, sem credencial) e `/api/v1/papagaio/metricas` com `Authorization: Bearer <SABIA_PAPAGAIO_TOKEN>` exclusivo no `.env` do servidor. Faz retentativa progressiva em `503`/falha de rede, deduplica snapshots por `(aplicacao, coletado_em)`, preserva a última coleta válida em `401`/`503` (sem zerar dados) e detecta reinício de JVM por `http.inicio_processo`.
2. **EMA (Demandas — somente leitura):** Consome `EMA_API_URL` (`https://emma.gestorgaio.com.br/api/integracao/papagaio/{resumo,aprovadas,encerradas}`) autenticando via `Authorization: Bearer <EMA_API_TOKEN>` (também aceita `PAPAGAIO_TOKEN` no `.env`). Por segurança, o token fica **exclusivamente no servidor** (nunca no navegador ou no repositório). Pagina automaticamente (`size=500`), trata `400`/`401`/`429` (`Retry-After`)/`503` e persiste snapshots históricos em `ema_summary_history`, `ema_aprovadas` e `ema_encerradas`.
2. **GAIO SSO Bridge (Tarefas — ativo):** Consome `GAIO_BRIDGE_URL` (`https://gestorgaio.com.br/api/sso/bridge/papagaio`) autenticando via header `X-GAIO-KEY` (`GAIO_SSO_KEY`), normaliza os campos (status, prioridade, progresso, valor, custo, complexidade e projeto) e persiste em `kanban_tasks` + `gaio_tasks_history`.
3. **Usuários Gaio (ativo via proxy backend):** Consome `GAIO_USERS_API_URL` (`https://gestorgaio.com.br/api/sso/bridge/papagaio`) com header `X-GAIO-KEY` (`GAIO_SSO_KEY`) ou ingestão direta de JSON (`POST /api/ingest/gaio-users`), persistindo os usuários em `gaio_users` + `gaio_users_history`.
4. **Telemetria (padrão `DATA_PROVIDER=public`):** Por padrão utiliza `backend/adapters/publicApisAdapter.js` (**JSONPlaceholder**, **DummyJSON**, **Open-Meteo** + métricas do Host OS). Quando as rotas oficiais de telemetria do Gaio estiverem disponíveis, copie `.env.example` para `.env`, configure `DATA_PROVIDER=gaio`, `GAIO_API_URL` e `GAIO_API_TOKEN`, e conecte o mapeamento em `backend/adapters/gaioApiAdapter.js`.

---

## 📁 Estrutura de Arquivos

Para manter o código organizado entre os membros da equipe, o repositório segue a estrutura abaixo:

```text
papagaio/
├── backend/
│   ├── adapters/       # PublicApisAdapter, GaioApiAdapter (SSO Bridge, Usuários, Telemetria) e EmaApiAdapter
│   ├── config/         # Configurações de ambiente (.env)
│   ├── db/             # Conexão SQLite nativo (node:sqlite), migrações idempotentes e seed histórico
│   ├── middleware/     # Autenticação via Bearer Token
│   ├── routes/         # Rotas REST (auth, ema, gaio, telemetry, kanban, ingest)
│   ├── services/       # Regras de negócio, sincronização EMA/Gaio, agregações e pipeline de ingestão
│   └── server.js       # Servidor Express + estáticos do frontend + agendamento
├── assets/             # Imagens, ícones e logotipos do projeto
├── css/
│   └── style.css       # Estilos globais e responsivos
├── js/
│   ├── api.js          # Cliente HTTP centralizado para /api/*
│   ├── auth.js         # Autenticação integrada ao backend
│   └── dashboard.js    # Dashboard analítico (Telemetria, Usuários Gaio, Tarefas Bridge, EMA e Kanban)
├── dashboard.html      # Tela principal pós-login
├── index.html          # Tela de autenticação (Login e Registro)
├── .env.example        # Exemplo de variáveis de ambiente e credenciais Gaio/EMA
├── package.json        # Dependências e scripts do servidor
├── context.md          # Arquitetura detalhada e contratos da API
├── Checklist.md        # Acompanhamento de fases e entregas
├── tasks_gaio_integracao.txt # Tasks Kanban da integração prontas para o board do Gaio
└── README.md           # Documentação principal do projeto
```