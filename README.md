# Papagaio 🦜

Documentação introdutória e especificações iniciais do projeto **Papagaio**.

---

## 🛠️ Tecnologias Utilizadas (Front-end Inicial)

* **HTML5:** Estruturação semântica das páginas.
* **CSS3:** Estilização moderna (Design System, CSS Variables, Flexbox, Grid) e responsividade mobile-first.
* **JavaScript (Vanilla):** Lógica de manipulação do DOM, transição de formulários em 1 clique, validações e orquestração de dados analíticos.
* **Identidade Visual:** **Tema Dark Slate** com paleta inspirada no novo **Emblema da Arara** (`#0B1120` Midnight Navy, `#162032` Dark Slate, Azul Royal `#2563EB`/`#3B82F6`, Verde Esmeralda `#10B981`, Laranja Quente `#F97316` e tipografia branca de alto contraste `#FFFFFF`/`#E2E8F0`).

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

### 3. Dashboard
* Estrutura pós-autenticação contendo os itens e funcionalidades do painel principal (painéis/gráficos a serem expandidos).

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
* `POST /api/auth/register/start`, `/api/auth/register/confirm`, `/api/auth/login`, `/api/auth/logout` — Autenticação com hash `scrypt` e token Bearer.
* `GET /api/profile` e `PUT /api/profile` — Leitura e atualização de perfil no SQLite.
* `GET /api/telemetry/metrics?app=all&period=dia` — Séries históricas (`dia`, `semana`, `mes`, `ano`) com Mínimo, Média e Máximo de **CPU, RAM e Usuários**, além de Uptime e Requisições.
* `GET /api/telemetry/realtime?app=all` — Leitura instantânea para os mostradores em tempo real.
* `GET /api/kanban/summary` e `GET /api/kanban/tasks` — Dados consolidados e tarefas do Kanban.
* `POST /api/ingest/sync` — Dispara ingestão ao vivo a partir das APIs externas configuradas.
* `POST /api/ingest/telemetry` e `POST /api/ingest/kanban` — Rotas de **ingestão direta via JSON** (prontas para webhooks ou scripts).
* `GET /api/ingest/logs` — Auditoria das últimas ingestões (endpoint, status, latência e quantidade de registros).

### Como plugar as APIs do Gaio depois
O backend usa o padrão **Adapter** em `backend/adapters/`:
1. Atualmente usa `DATA_PROVIDER=public` (`backend/adapters/publicApisAdapter.js`), consumindo **JSONPlaceholder**, **DummyJSON**, **Open-Meteo** e métricas reais do sistema operacional.
2. Quando as APIs oficiais do Gaio estiverem prontas, copie `.env.example` para `.env`, defina `DATA_PROVIDER=gaio`, `GAIO_API_URL` e `GAIO_API_TOKEN`, e ajuste apenas o mapeamento dos campos em `backend/adapters/gaioApiAdapter.js`.

---

## 📁 Estrutura de Arquivos

Para manter o código organizado entre os membros da equipe, o repositório segue a estrutura abaixo:

```text
papagaio/
├── backend/
│   ├── adapters/       # PublicApisAdapter (atual) e GaioApiAdapter (futuro)
│   ├── config/         # Configurações de ambiente (.env)
│   ├── db/             # Conexão SQLite nativo (node:sqlite) e seed histórico
│   ├── middleware/     # Autenticação via Bearer Token
│   ├── routes/         # Rotas REST (auth, telemetry, kanban, ingest)
│   ├── services/       # Regras de negócio, agregações e pipeline de ingestão
│   └── server.js       # Servidor Express + estáticos do frontend
├── assets/             # Imagens, ícones e logotipos do projeto
├── css/
│   └── style.css       # Estilos globais e responsivos
├── js/
│   ├── api.js          # Cliente HTTP centralizado para /api/*
│   ├── auth.js         # Autenticação integrada ao backend
│   └── dashboard.js    # Dashboard analítico (Telemetria + Kanban) integrado
├── dashboard.html      # Tela principal pós-login
├── index.html          # Tela de autenticação (Login e Registro)
├── .env.example        # Exemplo de variáveis de ambiente
├── package.json        # Dependências e scripts do servidor
└── README.md           # Documentação do projeto
```