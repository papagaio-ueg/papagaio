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
  * **SQLite Local (`node:sqlite` nativo):** Banco relacional leve em `data/papagaio.db` (com WAL e índices temporais) armazenando histórico de métricas por dia/semana/mês/ano, tarefas do Kanban, usuários, sessões e logs de auditoria de ingestão — com schema pronto para migração futura para PostgreSQL.
  * **Segurança de Autenticação:** Senhas com hash `crypto.scrypt` + salt aleatório, tokens de sessão Bearer (expiração de 7 dias) e códigos de verificação de 6 dígitos armazenados no banco com expiração de 15 minutos.
  * **Arquitetura de Adapters (`backend/adapters/`):**
    * **`publicApisAdapter.js` (Ativo via `DATA_PROVIDER=public`):** Consome APIs públicas reais da internet (**JSONPlaceholder**, **DummyJSON**, **Open-Meteo**) e métricas reais do sistema operacional (`os` / `process`) para validar todo o fluxo ponta a ponta.
    * **`gaioApiAdapter.js` (Pronto para `DATA_PROVIDER=gaio`):** Contrato idêntico pronto para plugar as APIs oficiais do ecossistema Gaio via variáveis de ambiente (`GAIO_API_URL`, `GAIO_API_TOKEN`) sem alterar rotas, banco ou front-end.
  * **Motor de Ingestão de Dados (`backend/services/ingestionService.js`):** Suporta sincronização sob demanda (`POST /api/ingest/sync`), agendamento automático periódico (`INGEST_INTERVAL_SECONDS`) e **ingestão direta de JSON via rota** (`POST /api/ingest/telemetry` e `POST /api/ingest/kanban`), registrando cada execução na tabela `ingestion_logs`.
* **Paleta de Cores Oficial (Dark Slate & Cores da Arara):**
  * **Emblema Oficial:** Círculo minimalista escuro com a arara geométrica estilizada em Azul Royal, Verde Esmeralda, Bico Laranja e face Branca.
  * **Superfícies Dark Slate:** `#0B1120` (Fundo principal da aplicação), `#162032` (Superfície dos cards e containers), `#101927` (Painéis internos e inputs).
  * **Azul Royal (Corpo da Arara):** `#2563EB` / `#3B82F6` (Botões de ação primários, status "Em Andamento", foco de campos e realces).
  * **Verde Esmeralda (Asa da Arara):** `#10B981` / `#34D399` (Status "Concluídas", badges de sucesso e botões de confirmação).
  * **Laranja Quente (Bico da Arara):** `#F97316` / `#EA580C` (Status "A Fazer", card de métrica em destaque e prazos iminentes).
  * **Tipografia de Alto Contraste (100% Visível):** `#FFFFFF` (Títulos, números e valores de alto impacto), `#E2E8F0` (Textos de corpo e formulários), `#94A3B8` (Legendas de apoio).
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

2. **Painel de Carga por Disciplina/Tag (Gráfico de Barras Horizontal):**
   * Mapeamento do esforço por etiquetas coloridas do Gaio.
   * Apresenta o número de tarefas por disciplina (ex.: *Matemática: 12 tarefas*, *História: 3 tarefas*, *Algoritmos: 9 tarefas*, etc.) com a paleta da Arara (Azul Royal, Verde Esmeralda, Laranja e Azul Claro).

3. **Painel de Prazos e Entregas (Saúde das Entregas):**
   * Indicador visual de velocímetro de saúde das entregas (% no prazo em Verde Esmeralda vs. % com atraso em Laranja).
   * Identificação dos gargalos e prazos da semana com cards contrastantes no tema Dark Slate (100% de legibilidade).

4. **Painel de Histórico e Linha do Tempo de Produtividade:**
   * Gráfico de evolução temporal de conclusão de tarefas em Verde Esmeralda e Azul Royal ao longo das semanas, alimentado dinamicamente pela rota `GET /api/kanban/summary`.

5. **Painel de Telemetria, Usuários e Ingestão de Dados (Visão Telemetria & Infra):**
   * Filtro por aplicação (`Todas`, `Gaio Core API`, `PostgreSQL DB`, `Gaio Auth & SSO`, `Frontend Web`, `Worker Jobs`) e por período histórico (**Dia / 24h**, **Semana / 7d**, **Mês / 30d**, **Ano / 12m**).
   * Estatísticas dinâmicas de **Mínimo, Média e Máximo** para **CPU (%)**, **Memória RAM (GB e %)** e **Número de Usuários**, além de **Uptime**, **Requisições/s**, temperatura e mostradores em tempo real (polling via `GET /api/telemetry/realtime`).
   * **Lista de Usuários da API Gaio (abaixo do gráfico de consumo de memória/CPU):** Consumo intermediado pelo backend (`GET /api/gaio/users`, `POST /api/gaio/users/sync`, `POST /api/ingest/gaio-users`) a partir de `https://gestorgaio.com.br/api/admin/daniel-tab/users`, persistindo os usuários (chave `"nome"`) na tabela `gaio_users` e snapshots em `gaio_users_history` no SQLite para futura implementação de histórico.
   * Botão de ingestão imediata (`POST /api/ingest/sync`) e tabela de auditoria em tempo real (`GET /api/ingest/logs`) exibindo endpoints consumidos, status, latência em ms e registros ingeridos.

---

## 3.3. Contratos da API REST (`/api/*`)
* **Saúde:** `GET /api/health`
* **Autenticação & Perfil:** `POST /api/auth/register/start`, `POST /api/auth/register/resend`, `POST /api/auth/register/confirm`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/profile`, `PUT /api/profile`
* **Telemetria Histórica e Tempo Real:** `GET /api/telemetry/applications`, `GET /api/telemetry/metrics?app=<id>&period=<dia|semana|mes|ano>`, `GET /api/telemetry/realtime?app=<id>`
* **Usuários & Tarefas Gaio (via Backend):** `GET /api/gaio/users`, `GET|POST /api/gaio/users/sync`, `GET /api/gaio/users/history`, `GET /api/gaio/tasks`, `GET|POST /api/gaio/tasks/sync`, `GET /api/gaio/tasks/history`
* **Kanban:** `GET /api/kanban/summary`, `GET /api/kanban/tasks`
* **Ingestão de Dados & Adapters:** `POST /api/ingest/sync`, `POST /api/ingest/telemetry`, `POST /api/ingest/kanban`, `POST /api/ingest/gaio-users`, `POST /api/ingest/gaio-tasks`, `GET /api/ingest/logs`, `GET /api/ingest/adapters`

---

## 4. Estrutura de Arquivos do Repositório
```text
papagaio/
├── backend/
│   ├── adapters/
│   │   ├── index.js               # Seleção dinâmica entre PublicApisAdapter e GaioApiAdapter
│   │   ├── publicApisAdapter.js   # Consumo de APIs públicas reais (JSONPlaceholder, DummyJSON, Open-Meteo + OS)
│   │   └── gaioApiAdapter.js      # Esqueleto pronto para integração com as APIs oficiais do Gaio
│   ├── config/
│   │   └── env.js                 # Variáveis de ambiente (.env) e configurações globais
│   ├── db/
│   │   ├── database.js            # Conexão SQLite nativo (node:sqlite) e criação do schema
│   │   └── seed.js                # Seed histórico (12 meses) e conta demo (aluno@ueg.br)
│   ├── middleware/
│   │   └── authMiddleware.js      # Validação de Bearer Token
│   ├── routes/
│   │   ├── authRoutes.js          # Rotas de autenticação e perfil
│   │   ├── gaioRoutes.js          # Rotas dos usuários Gaio (daniel-tab/users + histórico)
│   │   ├── telemetryRoutes.js     # Rotas de telemetria histórica e tempo real
│   │   ├── kanbanRoutes.js        # Rotas do resumo e tarefas do Kanban
│   │   └── ingestionRoutes.js     # Rotas de sincronização externa, ingestão JSON direta e logs
│   ├── services/
│   │   ├── authService.js         # Regras de cadastro, scrypt, sessões e perfil
│   │   ├── gaioUsersService.js    # Sincronização, persistência SQLite e histórico de usuários Gaio
│   │   ├── ingestionService.js    # Pipeline de ingestão e auditoria
│   │   ├── telemetryService.js    # Agregações históricas (dia/semana/mês/ano) e min/média/máx
│   │   └── kanbanService.js       # Cálculos de KPIs, funil, disciplinas, gargalos e linha do tempo
│   └── server.js                  # Servidor Express (API REST + Frontend estático + agendamento)
├── assets/                        # Logotipos e Favicon PNG de alta resolução
├── css/
│   └── style.css                  # Folha de estilo unificada (Tema Dark Slate Arara + Drivy)
├── js/
│   ├── api.js                     # Cliente HTTP centralizado para comunicação com /api/*
│   ├── auth.js                    # Lógica de autenticação integrada ao backend (com fallback local)
│   └── dashboard.js               # Dashboard analítico (Telemetria, Usuários, Logs e Kanban) via API
├── dashboard.html                 # Visão analítica pós-login em tema Dark Slate
├── index.html                     # Ponto de entrada (Login, Registro e Verificação de E-mail)
├── .env.example                   # Modelo de configuração de ambiente e DATA_PROVIDER
├── .gitignore                     # Ignora node_modules/, .env e data/*.db
├── package.json                   # Dependências Express/CORS/dotenv e scripts start/dev
├── context.md                     # Especificação e arquitetura completa do projeto
├── Checklist.md                   # Acompanhamento detalhado das etapas e entregas
└── README.md                      # Apresentação geral e instruções de execução
```

---

## 5. Repositório Oficial
* **GitHub:** [https://github.com/papagaio-ueg/papagaio/](https://github.com/papagaio-ueg/papagaio/)
