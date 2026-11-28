/**
 * PAPAGaio 🦜 - Lógica do Dashboard Analítico (Dark Slate Theme)
 * Arquivo: js/dashboard.js
 * 
 * Implementa:
 * 1. Recuperação e exibição de dados da sessão autenticada
 * 2. Modal interativo de Perfil (alteração de foto, preset de avatar, nome de exibição)
 * 3. Armazenamento temporário no navegador (sessionStorage e localStorage)
 * 4. Gráfico Donut (Funil do Kanban: A Fazer, Em Andamento, Concluídas) com Paleta da Arara
 * 5. Gráfico de Barras Horizontal (Carga por Disciplina / Tag) em Azul, Verde e Laranja
 * 6. Indicador Velocímetro / Gauge (Saúde das Entregas no Prazo vs. Atrasos)
 * 7. Gráfico de Linha (Evolução Temporal de Entregas)
 * 8. Notificações Toast no Dashboard e Tratamento de Logout
 */

(function () {
  'use strict';

  // ==========================================================================
  // SISTEMA DE NOTIFICAÇÕES (TOAST)
  // ==========================================================================
  const toastContainer = document.getElementById('toastContainer');

  function showToast({ title, message, type = 'info', duration = 4500 }) {
    if (!toastContainer) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'warning') icon = '⚠️';
    if (type === 'error') icon = '❌';

    toast.innerHTML = `
      <span class="toast-icon">${icon}</span>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        <div class="toast-message">${message}</div>
      </div>
      <button type="button" class="toast-close" aria-label="Fechar notificação">&times;</button>
    `;

    toastContainer.appendChild(toast);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        toast.classList.add('show');
      });
    });

    const closeBtn = toast.querySelector('.toast-close');
    const dismiss = () => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    };

    if (closeBtn) closeBtn.addEventListener('click', dismiss);
    if (duration > 0) setTimeout(dismiss, duration);
  }

  // ==========================================================================
  // INFORMAÇÕES DO USUÁRIO E SESSÃO (PROTÓTIPO COM STORAGE DO NAVEGADOR)
  // ==========================================================================
  const btnOpenProfile = document.getElementById('btnOpenProfile');
  const userNameDisplay = document.getElementById('userNameDisplay');
  const userEmailDisplay = document.getElementById('userEmailDisplay');
  const userAvatar = document.getElementById('userAvatar');
  const btnLogout = document.getElementById('btnLogout');
  const currentDateDisplay = document.getElementById('currentDateDisplay');

  // Estado padrão do usuário
  let currentUser = {
    name: 'Estudante Gaio',
    email: 'aluno@ueg.br',
    avatar: null,
    avatarType: 'initials' // 'image' | 'preset' | 'initials'
  };

  // Recupera dados salvos da sessão ativa ou armazenamento local do navegador
  const rawSession = sessionStorage.getItem('papagaio_current_user');
  const rawLocal = localStorage.getItem('papagaio_current_user');
  const savedData = rawSession || rawLocal;

  if (savedData) {
    try {
      const parsed = JSON.parse(savedData);
      if (parsed.name) currentUser.name = parsed.name;
      if (parsed.email) currentUser.email = parsed.email;
      if (parsed.avatar !== undefined) currentUser.avatar = parsed.avatar;
      if (parsed.avatarType) currentUser.avatarType = parsed.avatarType;
    } catch (e) {
      console.warn('Erro ao carregar dados do usuário:', e);
    }
  }

  // Verifica se há cadastro prévio sincronizado no banco local 'papagaio_users'
  try {
    const usersDb = JSON.parse(localStorage.getItem('papagaio_users') || '[]');
    const matched = usersDb.find(u => u.email && u.email.toLowerCase() === currentUser.email.toLowerCase());
    if (matched) {
      if (matched.name && !rawSession) currentUser.name = matched.name;
      if (matched.avatar !== undefined && currentUser.avatar === null) {
        currentUser.avatar = matched.avatar;
        currentUser.avatarType = matched.avatarType || 'image';
      }
    }
  } catch (e) {
    console.warn('Erro ao consultar papagaio_users:', e);
  }

  // Renderiza as informações do perfil no Header do Dashboard
  function renderUserBadge() {
    if (userNameDisplay) userNameDisplay.textContent = currentUser.name;
    if (userEmailDisplay) userEmailDisplay.textContent = currentUser.email;

    if (userAvatar) {
      if (currentUser.avatarType === 'image' && currentUser.avatar) {
        userAvatar.innerHTML = `<img src="${currentUser.avatar}" alt="Foto de ${currentUser.name}" class="user-avatar-img">`;
      } else if (currentUser.avatarType === 'preset' && currentUser.avatar) {
        userAvatar.innerHTML = `<span class="user-avatar-emoji">${currentUser.avatar}</span>`;
      } else {
        const initials = currentUser.name
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map(part => part[0].toUpperCase())
          .join('');
        userAvatar.textContent = initials || 'PG';
      }
    }
  }

  // Inicializa o badge com os dados carregados
  renderUserBadge();

  // Data atual formatada
  if (currentDateDisplay) {
    const now = new Date();
    const options = { month: 'long', year: 'numeric', day: 'numeric' };
    currentDateDisplay.textContent = now.toLocaleDateString('pt-BR', options);
  }

  // Ação de Logout
  if (btnLogout) {
    btnLogout.addEventListener('click', () => {
      sessionStorage.removeItem('papagaio_current_user');
      window.location.href = 'index.html';
    });
  }

  // ==========================================================================
  // MODAL DE PERFIL: CONTROLE E INTERATIVIDADE
  // ==========================================================================
  const profileModal = document.getElementById('profileModal');
  const btnCloseProfileModal = document.getElementById('btnCloseProfileModal');
  const btnCancelProfile = document.getElementById('btnCancelProfile');
  const profileForm = document.getElementById('profileForm');
  const profileDisplayName = document.getElementById('profileDisplayName');
  const profileEmailDisplayOnly = document.getElementById('profileEmailDisplayOnly');
  const profileNameError = document.getElementById('profileNameError');
  const profilePhotoFile = document.getElementById('profilePhotoFile');
  const btnRemovePhoto = document.getElementById('btnRemovePhoto');
  const profileAvatarPreview = document.getElementById('profileAvatarPreview');
  const profileAvatarText = document.getElementById('profileAvatarText');
  const profileAvatarImg = document.getElementById('profileAvatarImg');
  const avatarPresetsList = document.getElementById('avatarPresetsList');
  const presetButtons = avatarPresetsList ? avatarPresetsList.querySelectorAll('.avatar-preset-btn') : [];

  // Estado temporário mantido durante a edição no modal
  let tempAvatar = null;
  let tempAvatarType = 'initials';

  // Atualiza o preview visual do avatar dentro do modal
  function updateModalAvatarPreview() {
    if (!profileAvatarPreview) return;

    if (tempAvatarType === 'image' && tempAvatar) {
      if (profileAvatarImg) {
        profileAvatarImg.src = tempAvatar;
        profileAvatarImg.style.display = 'block';
      }
      if (profileAvatarText) {
        profileAvatarText.style.display = 'none';
      }
    } else if (tempAvatarType === 'preset' && tempAvatar) {
      if (profileAvatarImg) {
        profileAvatarImg.style.display = 'none';
      }
      if (profileAvatarText) {
        profileAvatarText.style.display = 'block';
        profileAvatarText.innerHTML = `<span class="profile-avatar-emoji">${tempAvatar}</span>`;
      }
    } else {
      // Iniciais baseadas no texto atual digitado ou nome atual
      if (profileAvatarImg) {
        profileAvatarImg.style.display = 'none';
      }
      if (profileAvatarText) {
        profileAvatarText.style.display = 'block';
        const nameVal = (profileDisplayName ? profileDisplayName.value : '').trim() || currentUser.name || 'PG';
        const initials = nameVal
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map(part => part[0].toUpperCase())
          .join('');
        profileAvatarText.textContent = initials || 'PG';
      }
    }

    // Atualiza estado visual ativo nos botões de preset
    presetButtons.forEach(btn => {
      const emoji = btn.getAttribute('data-preset-emoji') || btn.textContent.trim();
      if (tempAvatarType === 'preset' && tempAvatar === emoji) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  // Abre a janela modal de configurações do perfil
  function openProfileModal() {
    if (!profileModal) return;

    // Carrega o estado atual para edição temporária
    tempAvatar = currentUser.avatar;
    tempAvatarType = currentUser.avatarType || (currentUser.avatar ? 'image' : 'initials');

    if (profileDisplayName) {
      profileDisplayName.value = currentUser.name;
      profileDisplayName.classList.remove('input-error');
    }
    if (profileEmailDisplayOnly) {
      profileEmailDisplayOnly.value = currentUser.email;
    }
    if (profileNameError) {
      profileNameError.textContent = '';
      profileNameError.classList.remove('visible');
    }
    if (profilePhotoFile) {
      profilePhotoFile.value = '';
    }

    updateModalAvatarPreview();

    profileModal.classList.add('active');
    profileModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');

    if (btnOpenProfile) {
      btnOpenProfile.setAttribute('aria-expanded', 'true');
    }

    // Foca suavemente no campo do nome
    setTimeout(() => {
      if (profileDisplayName) {
        profileDisplayName.focus();
        profileDisplayName.select();
      }
    }, 120);
  }

  // Fecha o modal de perfil
  function closeProfileModal() {
    if (!profileModal) return;

    profileModal.classList.remove('active');
    profileModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');

    if (btnOpenProfile) {
      btnOpenProfile.setAttribute('aria-expanded', 'false');
      btnOpenProfile.focus();
    }
  }

  // Abertura do perfil ao clicar no botão do Header (ou no avatar/nome)
  if (btnOpenProfile) {
    btnOpenProfile.addEventListener('click', (e) => {
      e.preventDefault();
      openProfileModal();
    });
  }

  // Botões de fechar modal
  if (btnCloseProfileModal) {
    btnCloseProfileModal.addEventListener('click', closeProfileModal);
  }

  if (btnCancelProfile) {
    btnCancelProfile.addEventListener('click', closeProfileModal);
  }

  // Fechar ao clicar fora do card (no backdrop)
  if (profileModal) {
    profileModal.addEventListener('click', (e) => {
      if (e.target === profileModal) {
        closeProfileModal();
      }
    });
  }

  // Fechar com a tecla Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && profileModal && profileModal.classList.contains('active')) {
      closeProfileModal();
    }
  });

  // Upload e preview imediato de foto de perfil
  if (profilePhotoFile) {
    profilePhotoFile.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
      if (!validTypes.includes(file.type.toLowerCase())) {
        showToast({
          title: 'Formato não suportado',
          message: 'Selecione uma imagem válida nos formatos PNG, JPG ou WEBP.',
          type: 'warning'
        });
        profilePhotoFile.value = '';
        return;
      }

      // Limite de 2MB para não exceder limites de quota de armazenamento local do navegador
      const maxSize = 2 * 1024 * 1024;
      if (file.size > maxSize) {
        showToast({
          title: 'Arquivo muito grande',
          message: 'A foto deve ter no máximo 2MB para armazenamento temporário no navegador.',
          type: 'warning'
        });
        profilePhotoFile.value = '';
        return;
      }

      const reader = new FileReader();
      reader.onload = function (event) {
        tempAvatar = event.target.result;
        tempAvatarType = 'image';
        updateModalAvatarPreview();
        showToast({
          title: 'Foto carregada',
          message: 'Clique em "Salvar Alterações" para confirmar a atualização.',
          type: 'info',
          duration: 3000
        });
      };
      reader.onerror = function () {
        showToast({
          title: 'Erro ao carregar',
          message: 'Não foi possível ler o arquivo selecionado.',
          type: 'error'
        });
      };
      reader.readAsDataURL(file);
    });
  }

  // Remover foto personalizada (retornar para as iniciais)
  if (btnRemovePhoto) {
    btnRemovePhoto.addEventListener('click', () => {
      tempAvatar = null;
      tempAvatarType = 'initials';
      if (profilePhotoFile) profilePhotoFile.value = '';
      updateModalAvatarPreview();
      showToast({
        title: 'Foto removida',
        message: 'O avatar padrão com suas iniciais será utilizado.',
        type: 'info',
        duration: 2500
      });
    });
  }

  // Seleção de presets temáticos
  presetButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const emoji = btn.getAttribute('data-preset-emoji') || btn.textContent.trim();
      tempAvatar = emoji;
      tempAvatarType = 'preset';
      if (profilePhotoFile) profilePhotoFile.value = '';
      updateModalAvatarPreview();
    });
  });

  // Atualização das iniciais no preview enquanto o usuário digita
  if (profileDisplayName) {
    profileDisplayName.addEventListener('input', () => {
      if (profileNameError) {
        profileNameError.textContent = '';
        profileNameError.classList.remove('visible');
        profileDisplayName.classList.remove('input-error');
      }
      if (tempAvatarType === 'initials') {
        updateModalAvatarPreview();
      }
    });
  }

  // Submissão do formulário de perfil (Salvar Alterações)
  if (profileForm) {
    profileForm.addEventListener('submit', (e) => {
      e.preventDefault();

      const newName = profileDisplayName ? profileDisplayName.value.trim() : '';

      // Validação do nome
      if (!newName) {
        if (profileNameError && profileDisplayName) {
          profileNameError.textContent = 'Por favor, informe seu nome de exibição.';
          profileNameError.classList.add('visible');
          profileDisplayName.classList.add('input-error');
          profileDisplayName.focus();
        }
        return;
      }

      if (newName.length < 2) {
        if (profileNameError && profileDisplayName) {
          profileNameError.textContent = 'O nome de exibição deve ter pelo menos 2 caracteres.';
          profileNameError.classList.add('visible');
          profileDisplayName.classList.add('input-error');
          profileDisplayName.focus();
        }
        return;
      }

      // Atualiza o estado
      currentUser.name = newName;
      currentUser.avatar = tempAvatar;
      currentUser.avatarType = tempAvatarType;

      // Armazena temporariamente no navegador
      try {
        sessionStorage.setItem('papagaio_current_user', JSON.stringify(currentUser));
        localStorage.setItem('papagaio_current_user', JSON.stringify(currentUser));

        // Sincroniza também no banco de usuários mock se houver conta correspondente
        const usersDb = JSON.parse(localStorage.getItem('papagaio_users') || '[]');
        const userIndex = usersDb.findIndex(u => u.email && u.email.toLowerCase() === currentUser.email.toLowerCase());
        if (userIndex !== -1) {
          usersDb[userIndex].name = currentUser.name;
          usersDb[userIndex].avatar = currentUser.avatar;
          usersDb[userIndex].avatarType = currentUser.avatarType;
          localStorage.setItem('papagaio_users', JSON.stringify(usersDb));
        }
      } catch (err) {
        console.warn('Erro ao salvar dados no navegador:', err);
      }

      // Reflete as alterações no cabeçalho imediatamente
      renderUserBadge();

      // Fecha o modal
      closeProfileModal();

      // Feedback visual de sucesso
      showToast({
        title: 'Perfil Atualizado com Sucesso!',
        message: 'Foto e nome de exibição foram atualizados e salvos no navegador.',
        type: 'success',
        duration: 4000
      });
    });
  }

  // ==========================================================================
  // CONFIGURAÇÃO DOS GRÁFICOS (CHART.JS) - DARK SLATE THEME
  // ==========================================================================

  // Configuração global de fontes e contraste para Dark Slate
  Chart.defaults.font.family = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  Chart.defaults.color = '#CBD5E1';

  // --------------------------------------------------------------------------
  // 1. PAINEL DE STATUS DAS TAREFAS: O "FUNIL" DO KANBAN (GRÁFICO DE ROSCA)
  // --------------------------------------------------------------------------
  const kanbanCanvas = document.getElementById('kanbanDonutChart');
  if (kanbanCanvas) {
    const kanbanData = {
      labels: ['A Fazer', 'Em Andamento', 'Concluídas'],
      datasets: [{
        data: [18, 12, 35],
        backgroundColor: [
          '#F97316', // Laranja Quente (A Fazer)
          '#3B82F6', // Azul Royal (Em Andamento)
          '#10B981'  // Verde Esmeralda (Concluídas)
        ],
        hoverBackgroundColor: [
          '#EA580C',
          '#2563EB',
          '#059669'
        ],
        borderWidth: 3,
        borderColor: '#162032',
        hoverOffset: 6
      }]
    };

    new Chart(kanbanCanvas, {
      type: 'doughnut',
      data: kanbanData,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            backgroundColor: '#0B1120',
            borderColor: '#3B82F6',
            borderWidth: 1.5,
            titleFont: { size: 13, weight: 'bold' },
            titleColor: '#FFFFFF',
            bodyFont: { size: 12 },
            bodyColor: '#E2E8F0',
            padding: 12,
            cornerRadius: 8,
            callbacks: {
              label: function (context) {
                const total = context.dataset.data.reduce((acc, val) => acc + val, 0);
                const value = context.parsed;
                const percentage = ((value / total) * 100).toFixed(1);
                return ` ${context.label}: ${value} tarefas (${percentage}%)`;
              }
            }
          }
        }
      }
    });
  }

  // --------------------------------------------------------------------------
  // 2. PAINEL DE CARGA POR DISCIPLINA / TAG (GRÁFICO DE BARRAS HORIZONTAL)
  // --------------------------------------------------------------------------
  const disciplineCanvas = document.getElementById('disciplineBarChart');
  if (disciplineCanvas) {
    const disciplineData = {
      labels: [
        'Fontend',
        'Refatoração',
        'Banco de Dados',
        'Requisitos',
        'Backend'
      ],
      datasets: [{
        label: 'Quantidade de Tarefas',
        data: [12, 9, 7, 5, 3], // Exemplo explícito: Matemática (12), História (3)
        backgroundColor: [
          '#3B82F6', // Azul Royal
          '#10B981', // Verde Esmeralda
          '#F97316', // Laranja Quente
          '#60A5FA', // Azul Claro
          '#34D399'  // Menta / Esmeralda Claro
        ],
        borderRadius: 6,
        barPercentage: 0.65
      }]
    };

    new Chart(disciplineCanvas, {
      type: 'bar',
      data: disciplineData,
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            backgroundColor: '#0B1120',
            borderColor: '#10B981',
            borderWidth: 1.5,
            titleColor: '#FFFFFF',
            bodyColor: '#E2E8F0',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (context) => ` ${context.parsed.x} tarefas vinculadas a esta tag`
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            max: 14,
            grid: {
              color: 'rgba(255, 255, 255, 0.08)'
            },
            ticks: {
              color: '#94A3B8',
              stepSize: 2,
              font: { weight: '600' }
            }
          },
          y: {
            grid: {
              display: false
            },
            ticks: {
              color: '#FFFFFF',
              font: { weight: '700' }
            }
          }
        }
      }
    });
  }

  // --------------------------------------------------------------------------
  // 3. PAINEL DE SAÚDE DAS ENTREGAS: VELOCÍMETRO / GAUGE SEMICIRCULAR
  // --------------------------------------------------------------------------
  const healthGaugeCanvas = document.getElementById('healthGaugeChart');
  if (healthGaugeCanvas) {
    const gaugeData = {
      labels: ['No Prazo', 'Com Atraso'],
      datasets: [{
        data: [30, 5],
        backgroundColor: [
          '#10B981', // Verde Esmeralda (No Prazo)
          '#F97316'  // Laranja Quente (Com Atraso)
        ],
        borderWidth: 0,
        circumference: 180,
        rotation: -90
      }]
    };

    new Chart(healthGaugeCanvas, {
      type: 'doughnut',
      data: gaugeData,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '76%',
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            backgroundColor: '#0B1120',
            borderColor: '#10B981',
            borderWidth: 1.5,
            titleColor: '#FFFFFF',
            bodyColor: '#E2E8F0',
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${ctx.raw} tarefas`
            }
          }
        }
      }
    });
  }

  // --------------------------------------------------------------------------
  // 4. PAINEL DE HISTÓRICO E LINHA DO TEMPO (EVOLUÇÃO TEMPORAL)
  // --------------------------------------------------------------------------
  const timelineCanvas = document.getElementById('timelineLineChart');
  if (timelineCanvas) {
    const timelineData = {
      labels: ['Semana 1', 'Semana 2', 'Semana 3', 'Semana 4 (Atual)'],
      datasets: [
        {
          label: 'Tarefas Concluídas',
          data: [6, 11, 15, 10],
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.18)',
          borderWidth: 3,
          fill: true,
          tension: 0.35,
          pointRadius: 5,
          pointBackgroundColor: '#34D399',
          pointBorderColor: '#059669',
          pointBorderWidth: 2
        },
        {
          label: 'Novas Demandas (Gaio)',
          data: [8, 14, 12, 11],
          borderColor: '#3B82F6',
          borderWidth: 2.5,
          borderDash: [5, 5],
          tension: 0.35,
          pointRadius: 4,
          pointBackgroundColor: '#60A5FA',
          pointBorderColor: '#1D4ED8',
          fill: false
        }
      ]
    };

    new Chart(timelineCanvas, {
      type: 'line',
      data: timelineData,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 12,
              usePointStyle: true,
              color: '#FFFFFF',
              font: { weight: '600' }
            }
          },
          tooltip: {
            backgroundColor: '#0B1120',
            borderColor: '#3B82F6',
            borderWidth: 1.5,
            titleColor: '#FFFFFF',
            bodyColor: '#E2E8F0',
            padding: 10,
            cornerRadius: 8
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 18,
            grid: {
              color: 'rgba(255, 255, 255, 0.08)'
            },
            ticks: {
              color: '#94A3B8',
              stepSize: 3
            }
          },
          x: {
            grid: {
              display: false
            },
            ticks: {
              color: '#CBD5E1',
              font: { weight: '600' }
            }
          }
        }
      }
    });
  }

  // ==========================================================================
  // MÓDULO DE TELEMETRIA & MONITORAMENTO DE APLICAÇÕES (ESTILO DRIVY)
  // Requisitos: Gráfico de uso de memória RAM / CPU de cada aplicação,
  // filtro de tempo (Dia, Semana, Mês, Ano), Máximo, Mínimo e Média.
  // ==========================================================================

  // Elementos do Alternador de Visões (Telemetria vs Kanban)
  const btnTabTelemetry = document.getElementById('btnTabTelemetry');
  const btnTabKanban = document.getElementById('btnTabKanban');
  const viewTelemetry = document.getElementById('viewTelemetry');
  const viewKanban = document.getElementById('viewKanban');

  // Alternador de Visões com persistência
  function switchDashboardView(targetView) {
    if (targetView === 'kanban') {
      if (btnTabKanban) {
        btnTabKanban.classList.add('active');
        btnTabKanban.setAttribute('aria-selected', 'true');
      }
      if (btnTabTelemetry) {
        btnTabTelemetry.classList.remove('active');
        btnTabTelemetry.setAttribute('aria-selected', 'false');
      }
      if (viewKanban) viewKanban.classList.add('active');
      if (viewTelemetry) viewTelemetry.classList.remove('active');
      localStorage.setItem('papagaio_active_view', 'kanban');
    } else {
      if (btnTabTelemetry) {
        btnTabTelemetry.classList.add('active');
        btnTabTelemetry.setAttribute('aria-selected', 'true');
      }
      if (btnTabKanban) {
        btnTabKanban.classList.remove('active');
        btnTabKanban.setAttribute('aria-selected', 'false');
      }
      if (viewTelemetry) viewTelemetry.classList.add('active');
      if (viewKanban) viewKanban.classList.remove('active');
      localStorage.setItem('papagaio_active_view', 'telemetry');

      // Garante redimensionamento suave do gráfico de telemetria
      if (window.telemetryChartInstance) {
        setTimeout(() => window.telemetryChartInstance.resize(), 60);
      }
    }
  }

  if (btnTabTelemetry) {
    btnTabTelemetry.addEventListener('click', () => switchDashboardView('telemetry'));
  }
  if (btnTabKanban) {
    btnTabKanban.addEventListener('click', () => switchDashboardView('kanban'));
  }

  // Restaura visão inicial
  const savedView = localStorage.getItem('papagaio_active_view') || 'telemetry';
  switchDashboardView(savedView);

  // --------------------------------------------------------------------------
  // DADOS E ESTRUTURA METODOLÓGICA DAS APLICAÇÕES E TELEMETRIA
  // --------------------------------------------------------------------------
  const APPS_METADATA = {
    all: {
      id: 'all',
      name: 'Todas as Aplicações',
      fullName: 'Todas as Aplicações (Visão Consolidada)',
      icon: '🌐',
      tech: 'Cluster Geral • 5 Serviços Ativos',
      port: 'Load Balancer :443',
      ramCapacityGB: 32.0
    },
    api: {
      id: 'api',
      name: 'Gaio Core API',
      fullName: 'Gaio Core API (FastAPI / Python)',
      icon: '⚡',
      tech: 'Python 3.12 / FastAPI • Uvicorn',
      port: 'Interno :8000',
      ramCapacityGB: 8.0
    },
    db: {
      id: 'db',
      name: 'PostgreSQL DB',
      fullName: 'PostgreSQL Database Cluster',
      icon: '🐘',
      tech: 'PostgreSQL 16.2 • PgBouncer Pool',
      port: 'Interno :5432',
      ramCapacityGB: 12.0
    },
    auth: {
      id: 'auth',
      name: 'Gaio Auth & SSO',
      fullName: 'Gaio Auth & SSO Service',
      icon: '🔐',
      tech: 'Go 1.22 • OAuth2 / JWT Engine',
      port: 'Interno :8080',
      ramCapacityGB: 4.0
    },
    frontend: {
      id: 'frontend',
      name: 'Frontend Web',
      fullName: 'Frontend Web Server (Node.js)',
      icon: '💻',
      tech: 'Node.js 20 • Nginx Reverse Proxy',
      port: 'Público :3000',
      ramCapacityGB: 4.0
    },
    worker: {
      id: 'worker',
      name: 'Worker Jobs',
      fullName: 'Worker Jobs & Celery Queue',
      icon: '⚙️',
      tech: 'Celery • Redis 7.2 Broker Queue',
      port: 'Assíncrono :6379',
      ramCapacityGB: 4.0
    }
  };

  // Séries temporais realistas para cada período e aplicação
  // Períodos: 'dia', 'semana', 'mes', 'ano'
  const TELEMETRY_DATA_REPOSITORY = {
    labels: {
      dia: ['00:00', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '24:00'],
      semana: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'],
      mes: ['Semana 1', 'Semana 2', 'Semana 3', 'Semana 4'],
      ano: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
    },
    series: {
      api: {
        dia: {
          cpu: [15.2, 12.8, 14.0, 18.5, 42.1, 65.4, 78.2, 84.6, 72.0, 58.3, 49.1, 32.5, 22.0],
          ramGB: [2.8, 2.7, 2.8, 3.1, 4.8, 6.2, 7.1, 7.4, 6.5, 5.6, 4.9, 3.8, 3.2]
        },
        semana: {
          cpu: [68.4, 74.2, 79.8, 84.6, 62.1, 38.5, 29.2],
          ramGB: [5.8, 6.5, 7.0, 7.4, 5.9, 3.9, 3.1]
        },
        mes: {
          cpu: [62.4, 71.8, 68.9, 74.5],
          ramGB: [5.6, 6.4, 6.1, 6.8]
        },
        ano: {
          cpu: [48.2, 53.1, 64.0, 70.2, 75.8, 81.4, 79.0, 84.6, 78.2, 72.1, 69.4, 62.0],
          ramGB: [4.2, 4.6, 5.5, 6.2, 6.8, 7.2, 7.0, 7.4, 6.9, 6.3, 6.0, 5.4]
        }
      },
      db: {
        dia: {
          cpu: [18.4, 16.2, 15.0, 19.8, 48.2, 72.5, 82.1, 88.9, 76.4, 64.2, 52.8, 36.1, 24.5],
          ramGB: [5.2, 5.1, 5.2, 5.8, 8.4, 10.1, 11.2, 11.6, 10.5, 9.4, 8.2, 6.8, 5.9]
        },
        semana: {
          cpu: [72.1, 78.6, 83.4, 88.9, 69.5, 41.2, 32.0],
          ramGB: [9.4, 10.3, 11.0, 11.6, 9.8, 6.8, 5.6]
        },
        mes: {
          cpu: [67.5, 76.2, 73.1, 80.4],
          ramGB: [8.9, 10.2, 9.7, 10.8]
        },
        ano: {
          cpu: [51.0, 56.4, 68.2, 75.1, 80.4, 86.2, 84.1, 88.9, 83.2, 76.8, 73.2, 65.4],
          ramGB: [6.8, 7.4, 8.8, 9.9, 10.6, 11.4, 11.0, 11.6, 10.8, 9.8, 9.4, 8.5]
        }
      },
      auth: {
        dia: {
          cpu: [8.5, 6.2, 7.1, 11.4, 28.6, 44.2, 52.1, 58.4, 49.2, 39.8, 31.4, 20.2, 12.0],
          ramGB: [1.1, 1.0, 1.1, 1.3, 2.2, 2.9, 3.3, 3.6, 3.1, 2.7, 2.3, 1.8, 1.4]
        },
        semana: {
          cpu: [46.8, 51.4, 55.2, 58.4, 42.1, 24.5, 18.2],
          ramGB: [2.8, 3.1, 3.4, 3.6, 2.9, 1.9, 1.5]
        },
        mes: {
          cpu: [42.1, 49.8, 46.5, 51.2],
          ramGB: [2.6, 3.1, 2.9, 3.3]
        },
        ano: {
          cpu: [31.2, 35.8, 43.1, 48.6, 52.4, 57.0, 55.2, 58.4, 54.1, 49.2, 45.8, 39.5],
          ramGB: [1.8, 2.1, 2.6, 3.0, 3.2, 3.5, 3.4, 3.6, 3.3, 3.0, 2.8, 2.4]
        }
      },
      frontend: {
        dia: {
          cpu: [10.2, 8.1, 9.0, 14.2, 35.4, 52.8, 62.4, 69.1, 57.8, 46.2, 38.1, 24.5, 15.0],
          ramGB: [1.4, 1.3, 1.4, 1.7, 2.6, 3.2, 3.5, 3.8, 3.3, 2.9, 2.5, 2.0, 1.6]
        },
        semana: {
          cpu: [55.2, 61.4, 66.8, 69.1, 50.4, 31.2, 23.8],
          ramGB: [3.0, 3.3, 3.6, 3.8, 3.1, 2.2, 1.8]
        },
        mes: {
          cpu: [49.5, 58.2, 54.1, 61.0],
          ramGB: [2.8, 3.4, 3.1, 3.5]
        },
        ano: {
          cpu: [37.4, 42.5, 51.0, 58.2, 62.4, 67.8, 65.9, 69.1, 64.8, 59.2, 54.6, 47.1],
          ramGB: [2.1, 2.4, 2.9, 3.3, 3.5, 3.7, 3.6, 3.8, 3.5, 3.2, 3.0, 2.6]
        }
      },
      worker: {
        dia: {
          cpu: [22.4, 18.5, 16.0, 24.1, 52.8, 68.4, 76.2, 82.0, 71.4, 59.8, 48.2, 35.1, 28.0],
          ramGB: [1.6, 1.5, 1.5, 1.9, 2.9, 3.4, 3.7, 3.9, 3.5, 3.1, 2.7, 2.2, 1.8]
        },
        semana: {
          cpu: [65.4, 71.8, 78.2, 82.0, 61.2, 39.4, 31.0],
          ramGB: [3.2, 3.5, 3.8, 3.9, 3.3, 2.4, 1.9]
        },
        mes: {
          cpu: [58.9, 68.4, 64.2, 72.1],
          ramGB: [3.0, 3.6, 3.3, 3.7]
        },
        ano: {
          cpu: [44.8, 49.2, 60.1, 68.4, 73.2, 79.5, 77.1, 82.0, 76.8, 71.0, 67.2, 58.4],
          ramGB: [2.4, 2.7, 3.2, 3.5, 3.7, 3.9, 3.8, 3.9, 3.7, 3.4, 3.2, 2.8]
        }
      }
    }
  };

  // Função para computar a série consolidada 'all' (Todas as Aplicações no Cluster)
  function getConsolidatedSeries(period) {
    const appKeys = ['api', 'db', 'auth', 'frontend', 'worker'];
    const sampleLength = TELEMETRY_DATA_REPOSITORY.labels[period].length;
    
    const cpuConsolidated = [];
    const ramGBConsolidated = [];

    for (let i = 0; i < sampleLength; i++) {
      let sumCpu = 0;
      let sumRamGB = 0;

      appKeys.forEach(key => {
        sumCpu += TELEMETRY_DATA_REPOSITORY.series[key][period].cpu[i];
        sumRamGB += TELEMETRY_DATA_REPOSITORY.series[key][period].ramGB[i];
      });

      // Média de CPU do cluster (ponderada pelos 16 vCPUs)
      const avgCpu = Math.round((sumCpu / appKeys.length) * 10) / 10;
      // Soma direta de RAM alocada de todas as aplicações (máx 32 GB)
      const totalRam = Math.round(sumRamGB * 10) / 10;

      cpuConsolidated.push(avgCpu);
      ramGBConsolidated.push(totalRam);
    }

    return {
      cpu: cpuConsolidated,
      ramGB: ramGBConsolidated
    };
  }

  // Obter dados dinâmicos de qualquer aplicação e período
  function getTelemetryDataset(appId, period) {
    if (appId === 'all') {
      return getConsolidatedSeries(period);
    }
    return TELEMETRY_DATA_REPOSITORY.series[appId][period];
  }

  // --------------------------------------------------------------------------
  // CÁLCULO DINÂMICO DE MÁXIMO, MÍNIMO E MÉDIA (CPU & RAM)
  // --------------------------------------------------------------------------
  function calculateMetrics(dataArray) {
    if (!dataArray || dataArray.length === 0) {
      return { min: 0, max: 0, avg: 0 };
    }
    const min = Math.min(...dataArray);
    const max = Math.max(...dataArray);
    const sum = dataArray.reduce((acc, val) => acc + val, 0);
    const avg = sum / dataArray.length;

    return {
      min: Math.round(min * 10) / 10,
      max: Math.round(max * 10) / 10,
      avg: Math.round(avg * 10) / 10
    };
  }

  // Estado atual dos controles
  let currentPeriod = 'dia';        // 'dia' | 'semana' | 'mes' | 'ano'
  let currentAppId = 'all';         // 'all' | 'api' | 'db' | 'auth' | 'frontend' | 'worker'
  let currentMetricMode = 'both';    // 'both' | 'cpu' | 'ram'

  // Elementos DOM do Dashboard de Telemetria
  const telemetryAppSelect = document.getElementById('telemetryAppSelect');
  const timeFilterButtons = document.querySelectorAll('.time-filter-btn');
  const metricToggleButtons = document.querySelectorAll('.metric-toggle-btn');
  const btnLiveSimulate = document.getElementById('btnLiveSimulate');

  // Elementos dos Cards de Estatísticas
  const telemetryActiveFilterBadge = document.getElementById('telemetryActiveFilterBadge');
  const chartActiveScopeText = document.getElementById('chartActiveScopeText');

  const cpuStatMin = document.getElementById('cpuStatMin');
  const cpuStatAvg = document.getElementById('cpuStatAvg');
  const cpuStatMax = document.getElementById('cpuStatMax');

  const ramStatMin = document.getElementById('ramStatMin');
  const ramStatMinPct = document.getElementById('ramStatMinPct');
  const ramStatAvg = document.getElementById('ramStatAvg');
  const ramStatAvgPct = document.getElementById('ramStatAvgPct');
  const ramStatMax = document.getElementById('ramStatMax');
  const ramStatMaxPct = document.getElementById('ramStatMaxPct');

  // Elementos dos Tacômetros e Hardware
  const cpuDialNeedle = document.getElementById('cpuDialNeedle');
  const cpuDialArc = document.getElementById('cpuDialArc');
  const cpuDialValue = document.getElementById('cpuDialValue');

  const ramDialNeedle = document.getElementById('ramDialNeedle');
  const ramDialArc = document.getElementById('ramDialArc');
  const ramDialValue = document.getElementById('ramDialValue');

  const tempPointer = document.getElementById('tempPointer');
  const tempReadingText = document.getElementById('tempReadingText');
  const liveRequestsDisplay = document.getElementById('liveRequestsDisplay');
  const liveUsersDisplay = document.getElementById('liveUsersDisplay');
  const telemetryAppsTableBody = document.getElementById('telemetryAppsTableBody');

  // Canvas do Gráfico de Telemetria
  const telemetryCanvas = document.getElementById('telemetryChartCanvas');
  let telemetryChart = null;

  // Atualização dos Dials (Tacômetros estilo Drivy - Varredura Real de 240 Graus)
  function updateHardwareGauges(liveCpuPercent, liveRamGB, maxRamGB) {
    const liveRamPercent = Math.min(Math.round((liveRamGB / maxRamGB) * 100), 100);

    // Tacômetro CPU (-120deg a +120deg, total 240deg de varredura clássica de velocímetro)
    // 0% = -120deg (8h), 50% = 0deg (12h - topo), 100% = +120deg (4h)
    const cpuAngle = -120 + (liveCpuPercent / 100) * 240;
    if (cpuDialNeedle) {
      cpuDialNeedle.style.transform = `rotate(${cpuAngle}deg)`;
    }
    if (cpuDialArc) {
      // Comprimento do arco de 240 graus (raio 52): (240/360) * 2 * PI * 52 = 217.8
      const arcOffset = 217.8 - (liveCpuPercent / 100) * 217.8;
      cpuDialArc.style.strokeDashoffset = arcOffset;
    }
    if (cpuDialValue) {
      cpuDialValue.textContent = `${liveCpuPercent}%`;
    }

    // Tacômetro RAM (-120deg a +120deg, total 240deg de varredura)
    const ramAngle = -120 + (liveRamPercent / 100) * 240;
    if (ramDialNeedle) {
      ramDialNeedle.style.transform = `rotate(${ramAngle}deg)`;
    }
    if (ramDialArc) {
      const arcOffset = 217.8 - (liveRamPercent / 100) * 217.8;
      ramDialArc.style.strokeDashoffset = arcOffset;
    }
    if (ramDialValue) {
      ramDialValue.textContent = `${liveRamPercent}%`;
    }

    // Temperatura de Operação da CPU (Escala linear milimetricamente alinhada: 20°C a 100°C)
    // 20°C = 0%, 40°C = 25%, 60°C = 50%, 80°C = 75%, 100°C = 100%
    const MIN_TEMP = 20;
    const MAX_TEMP = 100;
    const dynamicTemp = Math.round(34 + (liveCpuPercent * 0.32));

    if (tempPointer) {
      const clamped = Math.min(Math.max(dynamicTemp, MIN_TEMP), MAX_TEMP);
      const sliderPct = ((clamped - MIN_TEMP) / (MAX_TEMP - MIN_TEMP)) * 100;
      tempPointer.style.left = `${sliderPct.toFixed(2)}%`;
    }

    if (tempReadingText) {
      let tempStatus = 'Normal';
      let statusColor = '#34D399';
      if (dynamicTemp >= 75) {
        tempStatus = 'Crítica';
        statusColor = '#EF4444';
      } else if (dynamicTemp >= 60) {
        tempStatus = 'Alta';
        statusColor = '#F97316';
      } else if (dynamicTemp >= 48) {
        tempStatus = 'Moderada';
        statusColor = '#F59E0B';
      }
      tempReadingText.innerHTML = `<span style="color: ${statusColor};">${dynamicTemp}°C • ${tempStatus}</span>`;
    }
  }

  // Renderização da Tabela de Aplicações Monitoradas
  function renderApplicationsTable(period) {
    if (!telemetryAppsTableBody) return;

    const appKeys = ['api', 'db', 'auth', 'frontend', 'worker'];
    let html = '';

    appKeys.forEach(key => {
      const meta = APPS_METADATA[key];
      const data = TELEMETRY_DATA_REPOSITORY.series[key][period];
      
      const cpuMetrics = calculateMetrics(data.cpu);
      const ramMetrics = calculateMetrics(data.ramGB);

      // Último ponto registrado como leitura ao vivo
      const currentCpu = data.cpu[data.cpu.length - 1];
      const currentRam = data.ramGB[data.ramGB.length - 1];
      const currentRamPct = Math.round((currentRam / meta.ramCapacityGB) * 100);

      html += `
        <tr>
          <td>
            <div class="app-identity-cell">
              <div class="app-icon-badge">${meta.icon}</div>
              <div class="app-name-block">
                <span class="app-name-main">${meta.name}</span>
                <span class="app-tech-sub">${meta.tech}</span>
              </div>
            </div>
          </td>
          <td>
            <span class="status-pill-online">
              <span class="server-status-dot"></span>
              Ativo
            </span>
          </td>
          <td>
            <div class="live-bar-wrapper">
              <span style="font-weight: 700; color: #FFFFFF; font-size: 0.85rem; min-width: 42px;">${currentCpu}%</span>
              <div class="live-bar-track">
                <div class="live-bar-fill-cpu" style="width: ${currentCpu}%;"></div>
              </div>
            </div>
          </td>
          <td>
            <div class="live-bar-wrapper">
              <span style="font-weight: 700; color: #C084FC; font-size: 0.85rem; min-width: 60px;">${currentRam} GB</span>
              <div class="live-bar-track">
                <div class="live-bar-fill-ram" style="width: ${currentRamPct}%;"></div>
              </div>
            </div>
          </td>
          <td>
            <span style="color: #34D399; font-weight: 600;">${cpuMetrics.min}%</span>
            <span style="color: var(--text-muted); margin: 0 4px;">/</span>
            <span style="color: #34D399; font-weight: 600;">${ramMetrics.min} GB</span>
          </td>
          <td>
            <span style="color: #60A5FA; font-weight: 700;">${cpuMetrics.avg}%</span>
            <span style="color: var(--text-muted); margin: 0 4px;">/</span>
            <span style="color: #60A5FA; font-weight: 700;">${ramMetrics.avg} GB</span>
          </td>
          <td>
            <span style="color: #F87171; font-weight: 800;">${cpuMetrics.max}%</span>
            <span style="color: var(--text-muted); margin: 0 4px;">/</span>
            <span style="color: #F87171; font-weight: 800;">${ramMetrics.max} GB</span>
          </td>
          <td>
            <button type="button" class="btn-filter-app" data-filter-app-id="${meta.id}">
              Filtrar no Gráfico
            </button>
          </td>
        </tr>
      `;
    });

    telemetryAppsTableBody.innerHTML = html;

    // Vincula eventos nos botões de filtragem rápida da tabela
    telemetryAppsTableBody.querySelectorAll('.btn-filter-app').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetApp = btn.getAttribute('data-filter-app-id');
        if (targetApp && telemetryAppSelect) {
          telemetryAppSelect.value = targetApp;
          currentAppId = targetApp;
          updateTelemetryDashboard();
          showToast({
            title: 'Aplicação Filtrada',
            message: `Visualizando telemetria de ${APPS_METADATA[targetApp].name}.`,
            type: 'info',
            duration: 2500
          });
        }
      });
    });
  }

  // --------------------------------------------------------------------------
  // ATUALIZAÇÃO INTEGRAL DO DASHBOARD DE TELEMETRIA
  // --------------------------------------------------------------------------
  function updateTelemetryDashboard() {
    const periodData = getTelemetryDataset(currentAppId, currentPeriod);
    const labels = TELEMETRY_DATA_REPOSITORY.labels[currentPeriod];
    const appMeta = APPS_METADATA[currentAppId];

    // Calcula Máximo, Mínimo e Média de CPU
    const cpuMetrics = calculateMetrics(periodData.cpu);
    // Calcula Máximo, Mínimo e Média de RAM (GB)
    const ramMetrics = calculateMetrics(periodData.ramGB);

    // Capacidade de RAM em GB
    const maxRamCapacity = appMeta.ramCapacityGB;

    // Atualiza os Cards de CPU
    if (cpuStatMin) cpuStatMin.textContent = `${cpuMetrics.min}%`;
    if (cpuStatAvg) cpuStatAvg.textContent = `${cpuMetrics.avg}%`;
    if (cpuStatMax) cpuStatMax.textContent = `${cpuMetrics.max}%`;

    // Atualiza os Cards de RAM
    const minRamPct = Math.round((ramMetrics.min / maxRamCapacity) * 100);
    const avgRamPct = Math.round((ramMetrics.avg / maxRamCapacity) * 100);
    const maxRamPct = Math.round((ramMetrics.max / maxRamCapacity) * 100);

    if (ramStatMin) ramStatMin.textContent = `${ramMetrics.min} GB`;
    if (ramStatMinPct) ramStatMinPct.textContent = `${minRamPct}% do total (${maxRamCapacity} GB)`;

    if (ramStatAvg) ramStatAvg.textContent = `${ramMetrics.avg} GB`;
    if (ramStatAvgPct) ramStatAvgPct.textContent = `${avgRamPct}% média calculada`;

    if (ramStatMax) ramStatMax.textContent = `${ramMetrics.max} GB`;
    if (ramStatMaxPct) ramStatMaxPct.textContent = `${maxRamPct}% pico alocado`;

    // Atualiza Badges de Escopo
    const periodNames = {
      dia: 'Últimas 24 Horas (Dia)',
      semana: 'Últimos 7 Dias (Semana)',
      mes: 'Últimos 30 Dias (Mês)',
      ano: 'Últimos 12 Meses (Ano)'
    };
    const periodLabel = periodNames[currentPeriod] || currentPeriod;

    if (telemetryActiveFilterBadge) {
      telemetryActiveFilterBadge.textContent = `Filtro: ${periodLabel} • ${appMeta.name}`;
    }
    if (chartActiveScopeText) {
      chartActiveScopeText.textContent = `Amostragem: ${periodLabel} • Aplicação: ${appMeta.fullName}`;
    }

    // Leitura atual (último ponto da série temporal)
    const currentLiveCpu = periodData.cpu[periodData.cpu.length - 1];
    const currentLiveRamGB = periodData.ramGB[periodData.ramGB.length - 1];
    updateHardwareGauges(currentLiveCpu, currentLiveRamGB, maxRamCapacity);

    // Atualiza Tabela Geral
    renderApplicationsTable(currentPeriod);

    // Converte a série de RAM em Porcentagem para o Gráfico
    const ramPercentSeries = periodData.ramGB.map(gb => Math.round((gb / maxRamCapacity) * 1000) / 10);

    // Atualiza ou Cria a Instância do Gráfico Chart.js
    renderTelemetryChart(labels, periodData.cpu, ramPercentSeries, periodData.ramGB, maxRamCapacity);
  }

  // --------------------------------------------------------------------------
  // RENDERIZAÇÃO DO GRÁFICO PRINCIPAL COM CHART.JS (NEON DRIVY STYLE)
  // --------------------------------------------------------------------------
  function renderTelemetryChart(labels, cpuData, ramPercentData, ramGBData, maxRamCapacity) {
    if (!telemetryCanvas) return;

    const ctx = telemetryCanvas.getContext('2d');

    // Gradientes luminosos
    const gradientCpu = ctx.createLinearGradient(0, 0, 0, 350);
    gradientCpu.addColorStop(0, 'rgba(0, 229, 255, 0.40)');
    gradientCpu.addColorStop(1, 'rgba(0, 229, 255, 0.00)');

    const gradientRam = ctx.createLinearGradient(0, 0, 0, 350);
    gradientRam.addColorStop(0, 'rgba(168, 85, 247, 0.40)');
    gradientRam.addColorStop(1, 'rgba(168, 85, 247, 0.00)');

    const datasets = [];

    // Dataset CPU
    if (currentMetricMode === 'both' || currentMetricMode === 'cpu') {
      datasets.push({
        label: 'Uso de Processador (CPU %)',
        data: cpuData,
        borderColor: '#00E5FF',
        backgroundColor: gradientCpu,
        borderWidth: 3,
        fill: true,
        tension: 0.38,
        pointRadius: 4,
        pointHoverRadius: 7,
        pointBackgroundColor: '#00E5FF',
        pointBorderColor: '#0B1120',
        pointBorderWidth: 2,
        yAxisID: 'y'
      });
    }

    // Dataset RAM
    if (currentMetricMode === 'both' || currentMetricMode === 'ram') {
      datasets.push({
        label: 'Uso de Memória RAM (% alocada)',
        data: ramPercentData,
        borderColor: '#A855F7',
        backgroundColor: gradientRam,
        borderWidth: 3,
        fill: true,
        tension: 0.38,
        pointRadius: 4,
        pointHoverRadius: 7,
        pointBackgroundColor: '#C084FC',
        pointBorderColor: '#0B1120',
        pointBorderWidth: 2,
        yAxisID: 'y'
      });
    }

    if (telemetryChart) {
      telemetryChart.data.labels = labels;
      telemetryChart.data.datasets = datasets;
      telemetryChart.update();
      return;
    }

    telemetryChart = new Chart(telemetryCanvas, {
      type: 'line',
      data: {
        labels: labels,
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            display: false // Usamos a legenda customizada com badges estilizados
          },
          tooltip: {
            backgroundColor: '#0B1120',
            borderColor: '#3B82F6',
            borderWidth: 1.5,
            titleFont: { size: 13, weight: 'bold' },
            titleColor: '#FFFFFF',
            bodyFont: { size: 12 },
            bodyColor: '#E2E8F0',
            padding: 12,
            cornerRadius: 8,
            callbacks: {
              label: function (context) {
                const datasetIndex = context.datasetIndex;
                const value = context.parsed.y;
                const dataIndex = context.dataIndex;

                if (context.dataset.label.includes('CPU')) {
                  return ` ⚡ CPU: ${value}% utilizado`;
                } else {
                  const gbVal = ramGBData ? ramGBData[dataIndex] : (value * maxRamCapacity / 100).toFixed(1);
                  return ` 💾 RAM: ${value}% (${gbVal} GB / ${maxRamCapacity} GB)`;
                }
              }
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            grid: {
              color: 'rgba(255, 255, 255, 0.06)'
            },
            ticks: {
              color: '#94A3B8',
              font: { weight: '600' },
              stepSize: 20,
              callback: (val) => `${val}%`
            }
          },
          x: {
            grid: {
              color: 'rgba(255, 255, 255, 0.04)'
            },
            ticks: {
              color: '#CBD5E1',
              font: { weight: '600' }
            }
          }
        }
      }
    });

    window.telemetryChartInstance = telemetryChart;
  }

  // --------------------------------------------------------------------------
  // EVENTOS DE INTERAÇÃO DOS FILTROS E CONTROLES
  // --------------------------------------------------------------------------

  // 1. Filtros de Período de Tempo: Dia, Semana, Mês, Ano
  timeFilterButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      timeFilterButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const period = btn.getAttribute('data-period');
      if (period) {
        currentPeriod = period;
        updateTelemetryDashboard();

        const periodNames = {
          dia: 'do Dia (24 Horas)',
          semana: 'da Semana (7 Dias)',
          mes: 'do Mês (30 Dias)',
          ano: 'do Ano (12 Meses)'
        };
        showToast({
          title: 'Período Atualizado',
          message: `Exibindo métricas ${periodNames[period]} para análise detalhada.`,
          type: 'info',
          duration: 3000
        });
      }
    });
  });

  // 2. Filtro de Aplicação
  if (telemetryAppSelect) {
    telemetryAppSelect.addEventListener('change', (e) => {
      currentAppId = e.target.value;
      updateTelemetryDashboard();

      showToast({
        title: 'Aplicação Selecionada',
        message: `Métricas ajustadas para ${APPS_METADATA[currentAppId].name}.`,
        type: 'info',
        duration: 2500
      });
    });
  }

  // 3. Alternador de Métricas (Ambos, CPU, RAM)
  metricToggleButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      metricToggleButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const mode = btn.getAttribute('data-mode');
      if (mode) {
        currentMetricMode = mode;
        updateTelemetryDashboard();
      }
    });
  });

  // 4. Botão de Atualização / Simulação de Ingestão em Tempo Real
  if (btnLiveSimulate) {
    btnLiveSimulate.addEventListener('click', () => {
      // Pequena oscilação realista nos últimos pontos da aplicação
      const appKeys = ['api', 'db', 'auth', 'frontend', 'worker'];
      appKeys.forEach(k => {
        const s = TELEMETRY_DATA_REPOSITORY.series[k][currentPeriod];
        const lastIdx = s.cpu.length - 1;
        const jitterCpu = (Math.random() * 6 - 3);
        const jitterRam = (Math.random() * 0.4 - 0.2);

        s.cpu[lastIdx] = Math.max(5, Math.min(96, Math.round((s.cpu[lastIdx] + jitterCpu) * 10) / 10));
        s.ramGB[lastIdx] = Math.max(0.5, Math.min(APPS_METADATA[k].ramCapacityGB, Math.round((s.ramGB[lastIdx] + jitterRam) * 10) / 10));
      });

      // Atualiza métricas secundárias
      if (liveRequestsDisplay) {
        const reqs = Math.round(1400 + Math.random() * 200);
        liveRequestsDisplay.textContent = `${reqs.toLocaleString('pt-BR')} req/s`;
      }
      if (liveUsersDisplay) {
        const users = Math.round(820 + Math.random() * 50);
        liveUsersDisplay.textContent = `${users} online`;
      }

      updateTelemetryDashboard();

      showToast({
        title: 'Métricas Sincronizadas',
        message: 'Telemetria do cluster e taxas de ingestão atualizadas com sucesso.',
        type: 'success',
        duration: 3000
      });
    });
  }

  // Inicializa o Dashboard de Telemetria
  updateTelemetryDashboard();

  // Polling sutil a cada 4 segundos para manter o dinamismo dos mostradores Drivy
  setInterval(() => {
    if (viewTelemetry && viewTelemetry.classList.contains('active')) {
      const data = getTelemetryDataset(currentAppId, currentPeriod);
      const lastIndex = data.cpu.length - 1;
      const baseCpu = data.cpu[lastIndex];
      const baseRam = data.ramGB[lastIndex];

      const jitterCpu = Math.round((baseCpu + (Math.random() * 3 - 1.5)) * 10) / 10;
      const jitterRam = Math.round((baseRam + (Math.random() * 0.2 - 0.1)) * 10) / 10;

      updateHardwareGauges(
        Math.max(2, Math.min(98, jitterCpu)),
        Math.max(0.2, jitterRam),
        APPS_METADATA[currentAppId].ramCapacityGB
      );
    }
  }, 4000);

})();
