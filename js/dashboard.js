/**
 * PAPAGaio 🦜 - Lógica do Dashboard Analítico Integrado ao Backend REST
 * Arquivo: js/dashboard.js
 *
 * Responsabilidades:
 * 1. Sessão autenticada e Modal de Perfil sincronizados com /api/profile (SQLite)
 * 2. Visão Telemetria & Infra consumindo /api/telemetry/metrics, /api/telemetry/realtime e /api/ingest/*
 * 3. Visão Fluxo Kanban consumindo /api/kanban/summary (alimentado por APIs públicas / futuro Gaio)
 * 4. Estatísticas dinâmicas de Máximo, Mínimo e Média para CPU, Memória RAM e Número de Usuários
 * 5. Auditoria visual da ingestão de APIs externas (endpoints, status, latência, registros)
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

  function escapeHtml(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ==========================================================================
  // INFORMAÇÕES DO USUÁRIO E SESSÃO (BACKEND + CACHE LOCAL)
  // ==========================================================================
  const btnOpenProfile = document.getElementById('btnOpenProfile');
  const userNameDisplay = document.getElementById('userNameDisplay');
  const userEmailDisplay = document.getElementById('userEmailDisplay');
  const userAvatar = document.getElementById('userAvatar');
  const btnLogout = document.getElementById('btnLogout');
  const currentDateDisplay = document.getElementById('currentDateDisplay');

  let currentUser = {
    name: 'Estudante Gaio',
    email: 'aluno@ueg.br',
    avatar: null,
    avatarType: 'initials'
  };

  const savedData = sessionStorage.getItem('papagaio_current_user') || localStorage.getItem('papagaio_current_user');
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

  function renderUserBadge() {
    if (userNameDisplay) userNameDisplay.textContent = currentUser.name;
    if (userEmailDisplay) userEmailDisplay.textContent = currentUser.email;

    if (userAvatar) {
      if (currentUser.avatarType === 'image' && currentUser.avatar) {
        userAvatar.innerHTML = `<img src="${currentUser.avatar}" alt="Foto de ${escapeHtml(currentUser.name)}" class="user-avatar-img">`;
      } else if (currentUser.avatarType === 'preset' && currentUser.avatar) {
        userAvatar.innerHTML = `<span class="user-avatar-emoji">${escapeHtml(currentUser.avatar)}</span>`;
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

  renderUserBadge();

  // Sincroniza perfil do usuário logado com o Backend se houver Bearer token
  async function hydrateUserProfileFromBackend() {
    if (!window.PapagaioAPI || !window.PapagaioAPI.getToken()) return;
    try {
      const res = await window.PapagaioAPI.getProfile();
      if (res && res.user) {
        currentUser = {
          id: res.user.id,
          name: res.user.name,
          email: res.user.email,
          avatar: res.user.avatar || null,
          avatarType: res.user.avatarType || 'initials'
        };
        sessionStorage.setItem('papagaio_current_user', JSON.stringify(currentUser));
        localStorage.setItem('papagaio_current_user', JSON.stringify(currentUser));
        renderUserBadge();
      }
    } catch (err) {
      console.warn('[PAPAGaio] Perfil mantido via cache local:', err.message);
    }
  }

  if (currentDateDisplay) {
    const now = new Date();
    currentDateDisplay.textContent = now.toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
      day: 'numeric'
    });
  }

  if (btnLogout) {
    btnLogout.addEventListener('click', async () => {
      try {
        if (window.PapagaioAPI && window.PapagaioAPI.getToken()) {
          await window.PapagaioAPI.logout();
        }
      } catch (_err) {
        // Ignora erro de rede no logout
      }
      if (window.PapagaioAPI) window.PapagaioAPI.clearToken();
      sessionStorage.removeItem('papagaio_current_user');
      window.location.href = 'index.html';
    });
  }

  // ==========================================================================
  // MODAL DE PERFIL: CONTROLE E PERSISTÊNCIA NO BACKEND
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

  let tempAvatar = null;
  let tempAvatarType = 'initials';

  function updateModalAvatarPreview() {
    if (!profileAvatarPreview) return;

    if (tempAvatarType === 'image' && tempAvatar) {
      if (profileAvatarImg) {
        profileAvatarImg.src = tempAvatar;
        profileAvatarImg.style.display = 'block';
      }
      if (profileAvatarText) profileAvatarText.style.display = 'none';
    } else if (tempAvatarType === 'preset' && tempAvatar) {
      if (profileAvatarImg) profileAvatarImg.style.display = 'none';
      if (profileAvatarText) {
        profileAvatarText.style.display = 'block';
        profileAvatarText.innerHTML = `<span class="profile-avatar-emoji">${escapeHtml(tempAvatar)}</span>`;
      }
    } else {
      if (profileAvatarImg) profileAvatarImg.style.display = 'none';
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

    presetButtons.forEach(btn => {
      const emoji = btn.getAttribute('data-preset-emoji') || btn.textContent.trim();
      btn.classList.toggle('active', tempAvatarType === 'preset' && tempAvatar === emoji);
    });
  }

  function openProfileModal() {
    if (!profileModal) return;

    tempAvatar = currentUser.avatar;
    tempAvatarType = currentUser.avatarType || (currentUser.avatar ? 'image' : 'initials');

    if (profileDisplayName) {
      profileDisplayName.value = currentUser.name;
      profileDisplayName.classList.remove('input-error');
    }
    if (profileEmailDisplayOnly) profileEmailDisplayOnly.value = currentUser.email;
    if (profileNameError) {
      profileNameError.textContent = '';
      profileNameError.classList.remove('visible');
    }
    if (profilePhotoFile) profilePhotoFile.value = '';

    updateModalAvatarPreview();
    profileModal.classList.add('active');
    profileModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    if (btnOpenProfile) btnOpenProfile.setAttribute('aria-expanded', 'true');

    setTimeout(() => {
      if (profileDisplayName) {
        profileDisplayName.focus();
        profileDisplayName.select();
      }
    }, 120);
  }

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

  if (btnOpenProfile) {
    btnOpenProfile.addEventListener('click', (e) => {
      e.preventDefault();
      openProfileModal();
    });
  }
  if (btnCloseProfileModal) btnCloseProfileModal.addEventListener('click', closeProfileModal);
  if (btnCancelProfile) btnCancelProfile.addEventListener('click', closeProfileModal);
  if (profileModal) {
    profileModal.addEventListener('click', (e) => {
      if (e.target === profileModal) closeProfileModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && profileModal && profileModal.classList.contains('active')) {
      closeProfileModal();
    }
  });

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

      if (file.size > 2 * 1024 * 1024) {
        showToast({
          title: 'Arquivo muito grande',
          message: 'A foto deve ter no máximo 2MB.',
          type: 'warning'
        });
        profilePhotoFile.value = '';
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        tempAvatar = event.target.result;
        tempAvatarType = 'image';
        updateModalAvatarPreview();
        showToast({
          title: 'Foto carregada',
          message: 'Clique em "Salvar Alterações" para gravar no servidor.',
          type: 'info',
          duration: 3000
        });
      };
      reader.readAsDataURL(file);
    });
  }

  if (btnRemovePhoto) {
    btnRemovePhoto.addEventListener('click', () => {
      tempAvatar = null;
      tempAvatarType = 'initials';
      if (profilePhotoFile) profilePhotoFile.value = '';
      updateModalAvatarPreview();
    });
  }

  presetButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      tempAvatar = btn.getAttribute('data-preset-emoji') || btn.textContent.trim();
      tempAvatarType = 'preset';
      if (profilePhotoFile) profilePhotoFile.value = '';
      updateModalAvatarPreview();
    });
  });

  if (profileDisplayName) {
    profileDisplayName.addEventListener('input', () => {
      if (profileNameError) {
        profileNameError.textContent = '';
        profileNameError.classList.remove('visible');
        profileDisplayName.classList.remove('input-error');
      }
      if (tempAvatarType === 'initials') updateModalAvatarPreview();
    });
  }

  if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newName = profileDisplayName ? profileDisplayName.value.trim() : '';

      if (newName.length < 2) {
        if (profileNameError && profileDisplayName) {
          profileNameError.textContent = 'O nome de exibição deve ter pelo menos 2 caracteres.';
          profileNameError.classList.add('visible');
          profileDisplayName.classList.add('input-error');
          profileDisplayName.focus();
        }
        return;
      }

      let savedInBackend = false;
      if (window.PapagaioAPI && window.PapagaioAPI.getToken()) {
        try {
          const res = await window.PapagaioAPI.updateProfile({
            name: newName,
            avatar: tempAvatar,
            avatarType: tempAvatarType
          });
          if (res && res.user) {
            currentUser = { ...currentUser, ...res.user };
            savedInBackend = true;
          }
        } catch (err) {
          console.warn('[PAPAGaio] Falha ao salvar perfil no backend, mantendo cache local:', err.message);
        }
      }

      if (!savedInBackend) {
        currentUser.name = newName;
        currentUser.avatar = tempAvatar;
        currentUser.avatarType = tempAvatarType;
      }

      sessionStorage.setItem('papagaio_current_user', JSON.stringify(currentUser));
      localStorage.setItem('papagaio_current_user', JSON.stringify(currentUser));

      renderUserBadge();
      closeProfileModal();

      showToast({
        title: 'Perfil Atualizado!',
        message: savedInBackend
          ? 'Alterações persistidas no banco SQLite do Backend.'
          : 'Alterações salvas localmente na sessão.',
        type: 'success',
        duration: 4000
      });
    });
  }

  // ==========================================================================
  // CONFIGURAÇÃO GLOBAL DO CHART.JS (PALETA ECOSSISTEMA GAIO / PAPAGAIO)
  // ==========================================================================
  function getEcoPalette() {
    if (window.PapagaioTheme && typeof window.PapagaioTheme.getPalette === 'function') {
      return window.PapagaioTheme.getPalette();
    }
    return {
      isDark: false,
      primary: '#57831E',
      primaryFill: 'rgba(87, 131, 30, 0.16)',
      forest: '#37541F',
      sage: '#2B845E',
      sageFill: 'rgba(43, 132, 94, 0.15)',
      gold: '#C98A1A',
      goldSoft: '#FDD177',
      goldFill: 'rgba(201, 138, 26, 0.16)',
      olive: '#6B8E23',
      teal: '#1F6F66',
      slate: '#52655D',
      danger: '#C44536',
      warning: '#C97B10',
      text: '#172620',
      muted: '#506059',
      grid: 'rgba(23, 38, 32, 0.08)',
      gridSubtle: 'rgba(23, 38, 32, 0.05)',
      surface: '#FFFEF9',
      tooltipBg: '#172620',
      tooltipBorder: '#57831E',
      tooltipTitle: '#FFF9ED',
      tooltipBody: '#E8F1E9',
      gaugeTrack: 'rgba(23, 38, 32, 0.10)'
    };
  }

  Chart.defaults.font.family = '"Aptos", "Segoe UI", "Inter", system-ui, sans-serif';
  Chart.defaults.color = getEcoPalette().muted;

  // Instâncias dos gráficos Kanban
  let kanbanDonutChart = null;
  let disciplineBarChart = null;
  let healthGaugeChart = null;
  let timelineLineChart = null;
  let lastKanbanSummary = null;
  let lastEmaPayload = null;
  let lastSabiaPayload = null;

  // ==========================================================================
  // MÓDULO KANBAN: DADOS AO VIVO VIA GET /api/kanban/summary
  // ==========================================================================
  function renderKanbanCharts(summary) {
    if (!summary) return;
    lastKanbanSummary = summary;
    const pal = getEcoPalette();

    // 1. KPIs
    const kpiPendingWeek = document.getElementById('kpiPendingWeek');
    const kpiCompletedMonth = document.getElementById('kpiCompletedMonth');
    const kpiOnTimeRate = document.getElementById('kpiOnTimeRate');
    const kpiTotalTags = document.getElementById('kpiTotalTags');
    const kanbanSourceBadge = document.getElementById('kanbanSourceBadge');

    if (kpiPendingWeek) kpiPendingWeek.textContent = Number(summary.kpis.pendingWeek || 0).toLocaleString('pt-BR');
    if (kpiCompletedMonth) kpiCompletedMonth.textContent = Number(summary.kpis.completedMonth || 0).toLocaleString('pt-BR');
    if (kpiOnTimeRate) kpiOnTimeRate.textContent = `${summary.kpis.onTimeRate}%`;
    if (kpiTotalTags) kpiTotalTags.textContent = summary.kpis.totalTags;
    if (kanbanSourceBadge && summary.meta && summary.meta.sources && summary.meta.sources.length) {
      const srcLabel = summary.meta.sources.includes('gaio-bridge') ? 'GAIO Bridge' : summary.meta.sources[0];
      kanbanSourceBadge.textContent = `Fonte: ${srcLabel} (${Number(summary.meta.totalTasks || 0).toLocaleString('pt-BR')} tarefas)`;
    }

    // Legendas do Funil
    const countTodo = document.getElementById('countTodo');
    const countDoing = document.getElementById('countDoing');
    const countDone = document.getElementById('countDone');
    if (countTodo) countTodo.textContent = summary.funnel.todo;
    if (countDoing) countDoing.textContent = summary.funnel.doing;
    if (countDone) countDone.textContent = summary.funnel.done;

    // 2. Gráfico Donut (Funil do Kanban)
    const kanbanCanvas = document.getElementById('kanbanDonutChart');
    const funnelValues = [summary.funnel.todo, summary.funnel.doing, summary.funnel.done];
    if (kanbanCanvas) {
      if (kanbanDonutChart) {
        kanbanDonutChart.data.datasets[0].data = funnelValues;
        kanbanDonutChart.update();
      } else {
        kanbanDonutChart = new Chart(kanbanCanvas, {
          type: 'doughnut',
          data: {
            labels: ['A Fazer', 'Em Andamento', 'Concluídas'],
            datasets: [{
              data: funnelValues,
              backgroundColor: [pal.gold, pal.primary, pal.sage],
              hoverBackgroundColor: ['#B57910', pal.forest, '#174438'],
              borderWidth: 3,
              borderColor: pal.surface,
              hoverOffset: 6
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '68%',
            plugins: {
              legend: { display: false },
              tooltip: {
                backgroundColor: pal.tooltipBg,
                borderColor: pal.tooltipBorder,
                borderWidth: 1.5,
                titleColor: pal.tooltipTitle,
                bodyColor: pal.tooltipBody,
                padding: 12,
                cornerRadius: 8,
                callbacks: {
                  label: (context) => {
                    const total = context.dataset.data.reduce((a, v) => a + v, 0) || 1;
                    const value = context.parsed;
                    return ` ${context.label}: ${value} tarefas (${((value / total) * 100).toFixed(1)}%)`;
                  }
                }
              }
            }
          }
        });
      }
    }

    // 3. Gráfico de Barras Horizontal (Carga por Projeto / Disciplina)
    const disciplineCanvas = document.getElementById('disciplineBarChart');
    const topDisciplines = (summary.disciplines || []).slice(0, 10);
    const discLabels = topDisciplines.map(d => d.tag.length > 28 ? `${d.tag.slice(0, 26)}…` : d.tag);
    const discCounts = topDisciplines.map(d => d.count);
    const discMax = Math.max(10, ...discCounts) + Math.max(2, Math.ceil(Math.max(10, ...discCounts) * 0.12));
    const barColors = [pal.primary, pal.sage, pal.gold, pal.teal, pal.forest, pal.olive, '#D99B26', pal.slate];

    if (disciplineCanvas) {
      if (disciplineBarChart) {
        disciplineBarChart.data.labels = discLabels;
        disciplineBarChart.data.datasets[0].data = discCounts;
        disciplineBarChart.options.scales.x.max = discMax;
        disciplineBarChart.update();
      } else {
        disciplineBarChart = new Chart(disciplineCanvas, {
          type: 'bar',
          data: {
            labels: discLabels,
            datasets: [{
              label: 'Quantidade de Tarefas',
              data: discCounts,
              backgroundColor: discLabels.map((_, idx) => barColors[idx % barColors.length]),
              borderRadius: 6,
              barPercentage: 0.65
            }]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                backgroundColor: pal.tooltipBg,
                borderColor: pal.tooltipBorder,
                borderWidth: 1.5,
                titleColor: pal.tooltipTitle,
                bodyColor: pal.tooltipBody,
                padding: 10,
                cornerRadius: 8,
                callbacks: {
                  label: (ctx) => ` ${ctx.parsed.x} tarefas vinculadas a esta tag`
                }
              }
            },
            scales: {
              x: {
                beginAtZero: true,
                max: discMax,
                grid: { color: pal.grid },
                ticks: { color: pal.muted, font: { weight: '600' } }
              },
              y: {
                grid: { display: false },
                ticks: { color: pal.text, font: { weight: '700' } }
              }
            }
          }
        });
      }
    }

    // 4. Saúde das Entregas (Gauge Semicircular + Estatísticas + Gargalos)
    const gaugeDisplayValue = document.getElementById('gaugeDisplayValue');
    const statOnTime = document.getElementById('statOnTime');
    const statLate = document.getElementById('statLate');
    const bottlenecksList = document.getElementById('kanbanBottlenecksList');

    if (gaugeDisplayValue) gaugeDisplayValue.textContent = `${summary.deliveryHealth.rate}%`;
    if (statOnTime) statOnTime.textContent = `${summary.deliveryHealth.onTime} tarefas`;
    if (statLate) statLate.textContent = `${summary.deliveryHealth.late} tarefas`;

    const healthGaugeCanvas = document.getElementById('healthGaugeChart');
    const gaugeVals = [summary.deliveryHealth.onTime, summary.deliveryHealth.late];
    if (healthGaugeCanvas) {
      if (healthGaugeChart) {
        healthGaugeChart.data.datasets[0].data = gaugeVals;
        healthGaugeChart.update();
      } else {
        healthGaugeChart = new Chart(healthGaugeCanvas, {
          type: 'doughnut',
          data: {
            labels: ['No Prazo', 'Com Atraso'],
            datasets: [{
              data: gaugeVals,
              backgroundColor: [pal.sage, pal.gold],
              borderWidth: 0,
              circumference: 180,
              rotation: -90
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '76%',
            plugins: {
              legend: { display: false },
              tooltip: {
                backgroundColor: pal.tooltipBg,
                borderColor: pal.tooltipBorder,
                borderWidth: 1.5,
                titleColor: pal.tooltipTitle,
                bodyColor: pal.tooltipBody,
                callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.raw} tarefas` }
              }
            }
          }
        });
      }
    }

    if (bottlenecksList && Array.isArray(summary.bottlenecks)) {
      if (summary.bottlenecks.length === 0) {
        bottlenecksList.innerHTML = `
          <div class="bottleneck-item">
            <div>
              <div class="bottleneck-task-name">Nenhum gargalo crítico encontrado</div>
              <span class="bottleneck-tag">Todas as entregas em dia</span>
            </div>
            <span class="bottleneck-due">OK</span>
          </div>
        `;
      } else {
        bottlenecksList.innerHTML = summary.bottlenecks.slice(0, 3).map(item => `
          <div class="bottleneck-item ${item.urgent ? 'urgent' : ''}">
            <div>
              <div class="bottleneck-task-name">${escapeHtml(item.title)}</div>
              <span class="bottleneck-tag">${escapeHtml(item.tag)}${item.assignee ? ` • ${escapeHtml(item.assignee)}` : ''}</span>
            </div>
            <span class="bottleneck-due">${escapeHtml(item.dueLabel)}</span>
          </div>
        `).join('');
      }
    }

    // 5. Linha do Tempo de Entregas
    const kanbanTimelineSubtitle = document.getElementById('kanbanTimelineSubtitle');
    if (kanbanTimelineSubtitle && summary.timeline) {
      kanbanTimelineSubtitle.textContent = summary.timeline.mode === 'monthly'
        ? 'Distribuição mensal pela data de criação (GAIO Bridge)'
        : 'Acompanhamento contínuo ao longo das últimas 4 semanas';
    }

    const timelineCanvas = document.getElementById('timelineLineChart');
    if (timelineCanvas && summary.timeline) {
      const maxVal = Math.max(10, ...summary.timeline.completed, ...summary.timeline.newDemands) + Math.max(4, Math.ceil(Math.max(10, ...summary.timeline.newDemands) * 0.12));
      if (timelineLineChart) {
        timelineLineChart.data.labels = summary.timeline.labels;
        timelineLineChart.data.datasets[0].data = summary.timeline.completed;
        timelineLineChart.data.datasets[1].data = summary.timeline.newDemands;
        timelineLineChart.options.scales.y.max = maxVal;
        timelineLineChart.update();
      } else {
        timelineLineChart = new Chart(timelineCanvas, {
          type: 'line',
          data: {
            labels: summary.timeline.labels,
            datasets: [
              {
                label: 'Tarefas Concluídas',
                data: summary.timeline.completed,
                borderColor: pal.sage,
                backgroundColor: pal.sageFill,
                borderWidth: 3,
                fill: true,
                tension: 0.35,
                pointRadius: 5,
                pointBackgroundColor: pal.sage,
                pointBorderColor: pal.surface,
                pointBorderWidth: 2
              },
              {
                label: 'Novas Demandas (API)',
                data: summary.timeline.newDemands,
                borderColor: pal.primary,
                borderWidth: 2.5,
                borderDash: [5, 5],
                tension: 0.35,
                pointRadius: 4,
                pointBackgroundColor: pal.primary,
                pointBorderColor: pal.surface,
                fill: false
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'top',
                align: 'end',
                labels: { boxWidth: 12, usePointStyle: true, color: pal.text, font: { weight: '600' } }
              },
              tooltip: {
                backgroundColor: pal.tooltipBg,
                borderColor: pal.tooltipBorder,
                borderWidth: 1.5,
                titleColor: pal.tooltipTitle,
                bodyColor: pal.tooltipBody,
                padding: 10,
                cornerRadius: 8
              }
            },
            scales: {
              y: {
                beginAtZero: true,
                max: maxVal,
                grid: { color: pal.grid },
                ticks: { color: pal.muted }
              },
              x: {
                grid: { display: false },
                ticks: { color: pal.text, font: { weight: '600' } }
              }
            }
          }
        });
      }
    }

    // 6. Resumo e filtros do Explorador de Tarefas GAIO
    updateGaioTasksSummaryAndFilters(summary);
  }

  const gaioTasksProjectFilter = document.getElementById('gaioTasksProjectFilter');
  const gaioTasksStatusFilter = document.getElementById('gaioTasksStatusFilter');
  const gaioTasksSearchInput = document.getElementById('gaioTasksSearchInput');
  const gaioTasksTableBody = document.getElementById('gaioTasksTableBody');
  const gaioTasksCountBadge = document.getElementById('gaioTasksCountBadge');
  const gaioTasksAvgProgress = document.getElementById('gaioTasksAvgProgress');
  const gaioTasksTotalValor = document.getElementById('gaioTasksTotalValor');
  const gaioTasksProjectsCount = document.getElementById('gaioTasksProjectsCount');
  const gaioTasksHistoryCount = document.getElementById('gaioTasksHistoryCount');
  const gaioTasksStatusBreakdown = document.getElementById('gaioTasksStatusBreakdown');

  function updateGaioTasksSummaryAndFilters(summary) {
    if (!summary) return;
    if (gaioTasksAvgProgress) gaioTasksAvgProgress.textContent = `${summary.kpis?.avgProgress ?? 0}%`;
    if (gaioTasksTotalValor) gaioTasksTotalValor.textContent = Number(summary.kpis?.totalValor || 0).toLocaleString('pt-BR');
    if (gaioTasksProjectsCount) gaioTasksProjectsCount.textContent = Number(summary.meta?.projectsCount || summary.disciplines?.length || 0);
    if (gaioTasksHistoryCount) gaioTasksHistoryCount.textContent = Number(summary.history?.snapshotsCount || 0);

    if (gaioTasksStatusBreakdown && summary.statusBreakdown) {
      const entries = Object.entries(summary.statusBreakdown).sort((a, b) => b[1] - a[1]);
      gaioTasksStatusBreakdown.innerHTML = entries.map(([label, count]) => `
        <span class="gaio-summary-pill">${escapeHtml(label)}: <strong>${Number(count).toLocaleString('pt-BR')}</strong></span>
      `).join('');
    }

    if (gaioTasksProjectFilter && Array.isArray(summary.disciplines)) {
      const currentVal = gaioTasksProjectFilter.value;
      gaioTasksProjectFilter.innerHTML = '<option value="">Todos os Projetos</option>' +
        summary.disciplines.map(d => `<option value="${escapeHtml(d.tag)}">${escapeHtml(d.tag)} (${d.count})</option>`).join('');
      if (currentVal && summary.disciplines.some(d => d.tag === currentVal)) {
        gaioTasksProjectFilter.value = currentVal;
      }
    }

    if (gaioTasksStatusFilter && summary.statusBreakdown) {
      const currentVal = gaioTasksStatusFilter.value;
      const entries = Object.entries(summary.statusBreakdown).sort((a, b) => b[1] - a[1]);
      gaioTasksStatusFilter.innerHTML = '<option value="">Todos os Status</option>' +
        entries.map(([st, cnt]) => `<option value="${escapeHtml(st)}">${escapeHtml(st)} (${cnt})</option>`).join('');
      if (currentVal && Object.prototype.hasOwnProperty.call(summary.statusBreakdown, currentVal)) {
        gaioTasksStatusFilter.value = currentVal;
      }
    }
  }

  function renderGaioTasksTable(tasks) {
    if (!gaioTasksTableBody) return;
    if (gaioTasksCountBadge) {
      gaioTasksCountBadge.textContent = `${tasks.length} tarefa(s) exibida(s)`;
    }
    if (!Array.isArray(tasks) || tasks.length === 0) {
      gaioTasksTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-muted);">Nenhuma tarefa encontrada com os filtros atuais.</td></tr>';
      return;
    }

    gaioTasksTableBody.innerHTML = tasks.map(t => {
      const statusCls = t.status === 'done'
        ? 'status-success'
        : t.status === 'doing'
          ? 'status-fallback'
          : 'status-error';
      const prioLabel = t.priority === 'urgent' ? 'P1 • Alta' : t.priority === 'high' ? 'P2 • Média' : `P${t.priorityNum || 3} • Normal`;
      const createdFmt = t.createdAtExternal ? new Date(t.createdAtExternal).toLocaleDateString('pt-BR') : '--';
      const rawIdDisplay = String(t.externalId || t.id).replace('gaio-task-', '');

      return `
        <tr>
          <td style="font-weight: 700; color: var(--eco-brand); white-space: nowrap;">#${escapeHtml(rawIdDisplay)}</td>
          <td>
            <span class="gaio-task-title-main">${escapeHtml(t.title)}</span>
            <span class="gaio-task-project-sub">${escapeHtml(t.projectName || t.tag)}</span>
          </td>
          <td>
            <span class="ingestion-status-pill ${statusCls}">${escapeHtml(t.rawStatus || t.status)}</span>
            <div class="gaio-task-progress-row">
              <div class="gaio-task-progress-track">
                <div class="gaio-task-progress-fill" style="width: ${Math.min(100, Math.max(0, Number(t.progress || 0)))}%;"></div>
              </div>
              <span style="font-size: 0.72rem; color: var(--text-muted);">${Number(t.progress || 0)}%</span>
            </div>
          </td>
          <td style="font-size: 0.8rem; color: var(--text-secondary);">${escapeHtml(t.assignee || 'Não atribuído')}</td>
          <td style="white-space: nowrap;">
            <span style="font-size: 0.76rem; color: var(--eco-gold-ink); font-weight: 600;">${escapeHtml(prioLabel)}</span>
            <div style="font-size: 0.74rem; color: var(--text-muted);">Valor: ${Number(t.valor || 0).toLocaleString('pt-BR')}</div>
          </td>
          <td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(createdFmt)}</td>
        </tr>
      `;
    }).join('');
  }

  async function loadGaioTasksList() {
    if (!window.PapagaioAPI || !gaioTasksTableBody) return;
    try {
      const filters = { limit: 150 };
      if (gaioTasksProjectFilter && gaioTasksProjectFilter.value) filters.tag = gaioTasksProjectFilter.value;
      if (gaioTasksStatusFilter && gaioTasksStatusFilter.value) filters.rawStatus = gaioTasksStatusFilter.value;
      if (gaioTasksSearchInput && gaioTasksSearchInput.value.trim()) filters.search = gaioTasksSearchInput.value.trim();

      const res = await window.PapagaioAPI.getKanbanTasks(filters);
      renderGaioTasksTable(res.tasks || []);
    } catch (err) {
      console.warn('[PAPAGaio] Erro ao carregar tarefas GAIO:', err.message);
    }
  }

  if (gaioTasksProjectFilter) gaioTasksProjectFilter.addEventListener('change', loadGaioTasksList);
  if (gaioTasksStatusFilter) gaioTasksStatusFilter.addEventListener('change', loadGaioTasksList);
  if (gaioTasksSearchInput) {
    let searchTimer = null;
    gaioTasksSearchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadGaioTasksList, 220);
    });
  }

  async function loadKanbanData() {
    if (!window.PapagaioAPI) return;
    try {
      const summary = await window.PapagaioAPI.getKanbanSummary();
      renderKanbanCharts(summary);
      loadGaioTasksList();
    } catch (err) {
      console.warn('[PAPAGaio] Erro ao carregar Kanban do backend:', err.message);
    }
  }

  // ==========================================================================
  // ALTERNADOR DE VISÕES (TELEMETRIA VS KANBAN VS EMA VS SABIÁ)
  // ==========================================================================
  const btnTabTelemetry = document.getElementById('btnTabTelemetry');
  const btnTabKanban = document.getElementById('btnTabKanban');
  const btnTabEma = document.getElementById('btnTabEma');
  const btnTabSabia = document.getElementById('btnTabSabia');
  const viewTelemetry = document.getElementById('viewTelemetry');
  const viewKanban = document.getElementById('viewKanban');
  const viewEma = document.getElementById('viewEma');
  const viewSabia = document.getElementById('viewSabia');

  function switchDashboardView(targetView) {
    const normalized = ['kanban', 'ema', 'sabia'].includes(targetView) ? targetView : 'telemetry';
    const tabs = [
      { key: 'telemetry', btn: btnTabTelemetry, panel: viewTelemetry },
      { key: 'kanban', btn: btnTabKanban, panel: viewKanban },
      { key: 'ema', btn: btnTabEma, panel: viewEma },
      { key: 'sabia', btn: btnTabSabia, panel: viewSabia }
    ];

    tabs.forEach(({ key, btn, panel }) => {
      const isActive = key === normalized;
      if (btn) {
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      }
      if (panel) {
        panel.classList.toggle('active', isActive);
      }
    });

    localStorage.setItem('papagaio_active_view', normalized);

    if (normalized === 'kanban') {
      loadKanbanData();
    } else if (normalized === 'ema') {
      loadEmaDashboard();
    } else if (normalized === 'sabia') {
      loadSabiaDashboard();
    } else if (window.telemetryChartInstance) {
      setTimeout(() => window.telemetryChartInstance.resize(), 60);
    }
  }

  if (btnTabTelemetry) btnTabTelemetry.addEventListener('click', () => switchDashboardView('telemetry'));
  if (btnTabKanban) btnTabKanban.addEventListener('click', () => switchDashboardView('kanban'));
  if (btnTabEma) btnTabEma.addEventListener('click', () => switchDashboardView('ema'));
  if (btnTabSabia) btnTabSabia.addEventListener('click', () => switchDashboardView('sabia'));

  // ==========================================================================
  // MÓDULO DE TELEMETRIA & INGESTÃO DE DADOS (BACKEND SQLITE + APIS PÚBLICAS)
  // ==========================================================================
  let currentPeriod = 'dia';        // 'dia' | 'semana' | 'mes' | 'ano'
  let currentAppId = 'all';         // 'all' | 'api' | 'db' | 'auth' | 'frontend' | 'worker'
  let currentMetricMode = 'both';   // 'both' | 'cpu' | 'ram' | 'users'
  let lastTelemetryPayload = null;

  const telemetryAppSelect = document.getElementById('telemetryAppSelect');
  const timeFilterButtons = document.querySelectorAll('.time-filter-btn');
  const metricToggleButtons = document.querySelectorAll('.metric-toggle-btn');
  const btnLiveSimulate = document.getElementById('btnLiveSimulate');
  const btnSyncKanban = document.getElementById('btnSyncKanban');

  const apiProviderBadge = document.getElementById('apiProviderBadge');
  const dbSamplesBadge = document.getElementById('dbSamplesBadge');
  const telemetryActiveFilterBadge = document.getElementById('telemetryActiveFilterBadge');
  const chartActiveScopeText = document.getElementById('chartActiveScopeText');
  const ramCapacityBadge = document.getElementById('ramCapacityBadge');

  const cpuStatMin = document.getElementById('cpuStatMin');
  const cpuStatAvg = document.getElementById('cpuStatAvg');
  const cpuStatMax = document.getElementById('cpuStatMax');

  const ramStatMin = document.getElementById('ramStatMin');
  const ramStatMinPct = document.getElementById('ramStatMinPct');
  const ramStatAvg = document.getElementById('ramStatAvg');
  const ramStatAvgPct = document.getElementById('ramStatAvgPct');
  const ramStatMax = document.getElementById('ramStatMax');
  const ramStatMaxPct = document.getElementById('ramStatMaxPct');

  const usersStatMin = document.getElementById('usersStatMin');
  const usersStatAvg = document.getElementById('usersStatAvg');
  const usersStatMax = document.getElementById('usersStatMax');

  const healthVerticalBar = document.getElementById('healthVerticalBar');
  const healthScorePercent = document.getElementById('healthScorePercent');
  const healthScoreStatus = document.getElementById('healthScoreStatus');
  const healthScoreDesc = document.getElementById('healthScoreDesc');

  const cpuDialNeedle = document.getElementById('cpuDialNeedle');
  const cpuDialArc = document.getElementById('cpuDialArc');
  const cpuDialValue = document.getElementById('cpuDialValue');

  const ramDialNeedle = document.getElementById('ramDialNeedle');
  const ramDialArc = document.getElementById('ramDialArc');
  const ramDialValue = document.getElementById('ramDialValue');

  const tempPointer = document.getElementById('tempPointer');
  const tempReadingText = document.getElementById('tempReadingText');
  const liveUptimeDisplay = document.getElementById('liveUptimeDisplay');
  const liveRequestsDisplay = document.getElementById('liveRequestsDisplay');
  const liveUsersDisplay = document.getElementById('liveUsersDisplay');
  const swapUsageText = document.getElementById('swapUsageText');
  const swapBarFill = document.getElementById('swapBarFill');

  const telemetryAppsTableBody = document.getElementById('telemetryAppsTableBody');
  const ingestionLogsTableBody = document.getElementById('ingestionLogsTableBody');
  const ingestionSummaryBadge = document.getElementById('ingestionSummaryBadge');

  const telemetryCanvas = document.getElementById('telemetryChartCanvas');
  let telemetryChart = null;

  function updateHardwareGauges({ cpuPct, ramGB, ramCapacityGB, temperatureC, requestsPerSec, usersOnline, uptimePct, healthScore, swapUsedGB, swapTotalGB }) {
    const safeCpu = Math.max(0, Math.min(100, Number(cpuPct) || 0));
    const safeRamPct = Math.max(0, Math.min(100, Math.round((Number(ramGB) / Math.max(1, Number(ramCapacityGB))) * 100)));

    const cpuAngle = -120 + (safeCpu / 100) * 240;
    if (cpuDialNeedle) cpuDialNeedle.style.transform = `rotate(${cpuAngle}deg)`;
    if (cpuDialArc) cpuDialArc.style.strokeDashoffset = 217.8 - (safeCpu / 100) * 217.8;
    if (cpuDialValue) cpuDialValue.textContent = `${Math.round(safeCpu)}%`;

    const ramAngle = -120 + (safeRamPct / 100) * 240;
    if (ramDialNeedle) ramDialNeedle.style.transform = `rotate(${ramAngle}deg)`;
    if (ramDialArc) ramDialArc.style.strokeDashoffset = 217.8 - (safeRamPct / 100) * 217.8;
    if (ramDialValue) ramDialValue.textContent = `${safeRamPct}%`;

    const dynamicTemp = Math.round(Number(temperatureC) || (34 + safeCpu * 0.32));
    if (tempPointer) {
      const clamped = Math.min(Math.max(dynamicTemp, 20), 100);
      const sliderPct = ((clamped - 20) / 80) * 100;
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

    if (liveUptimeDisplay && uptimePct !== undefined) {
      liveUptimeDisplay.textContent = `${Number(uptimePct).toFixed(2)}%`;
    }
    if (liveRequestsDisplay && requestsPerSec !== undefined) {
      liveRequestsDisplay.textContent = `${Number(requestsPerSec).toLocaleString('pt-BR')} req/s`;
    }
    if (liveUsersDisplay && usersOnline !== undefined) {
      liveUsersDisplay.textContent = `${Number(usersOnline).toLocaleString('pt-BR')} online`;
    }

    if (healthScore !== undefined) {
      const score = Math.max(0, Math.min(100, Math.round(healthScore)));
      if (healthScorePercent) healthScorePercent.textContent = `${score}%`;
      if (healthScoreStatus) {
        healthScoreStatus.textContent = score >= 90 ? 'Excelente' : score >= 75 ? 'Estável' : 'Atenção';
      }
      if (healthVerticalBar) {
        const activeSegments = Math.round(score / 10);
        const segs = healthVerticalBar.querySelectorAll('.health-segment');
        segs.forEach((seg, idx) => {
          // Segmentos do fundo para o topo
          const fromBottom = segs.length - idx;
          seg.classList.toggle('active', fromBottom <= activeSegments);
        });
      }
    }

    if (swapUsedGB !== undefined && swapTotalGB !== undefined) {
      const swapPct = Math.min(100, Math.round((swapUsedGB / swapTotalGB) * 100));
      if (swapUsageText) swapUsageText.textContent = `${swapUsedGB} GB / ${swapTotalGB.toFixed(1)} GB (${swapPct}%)`;
      if (swapBarFill) swapBarFill.style.width = `${swapPct}%`;
    }
  }

  function renderApplicationsTable(rows) {
    if (!telemetryAppsTableBody || !Array.isArray(rows)) return;

    telemetryAppsTableBody.innerHTML = rows.map(app => `
      <tr>
        <td>
          <div class="app-identity-cell">
            <div class="app-icon-badge">${escapeHtml(app.icon)}</div>
            <div class="app-name-block">
              <span class="app-name-main">${escapeHtml(app.name)}</span>
              <span class="app-tech-sub">${escapeHtml(app.tech)}</span>
            </div>
          </div>
        </td>
        <td>
          <span class="status-pill-online">
            <span class="server-status-dot"></span>
            ${app.status === 'degraded' ? 'Fallback' : 'Ativo'}
          </span>
        </td>
        <td>
          <div class="live-bar-wrapper">
            <span style="font-weight: 700; color: var(--ink); font-size: 0.85rem; min-width: 44px;">${app.currentCpu}%</span>
            <div class="live-bar-track">
              <div class="live-bar-fill-cpu" style="width: ${Math.min(100, app.currentCpu)}%;"></div>
            </div>
          </div>
        </td>
        <td>
          <div class="live-bar-wrapper">
            <span style="font-weight: 700; color: var(--eco-sage); font-size: 0.85rem; min-width: 62px;">${app.currentRamGB} GB</span>
            <div class="live-bar-track">
              <div class="live-bar-fill-ram" style="width: ${Math.min(100, app.currentRamPct)}%;"></div>
            </div>
          </div>
        </td>
        <td>
          <span style="color: var(--eco-sage); font-weight: 600;">${app.cpu.min}%</span>
          <span style="color: var(--text-muted); margin: 0 4px;">/</span>
          <span style="color: var(--eco-sage); font-weight: 600;">${app.ram.min} GB</span>
        </td>
        <td>
          <span style="color: var(--eco-brand); font-weight: 700;">${app.cpu.avg}%</span>
          <span style="color: var(--text-muted); margin: 0 4px;">/</span>
          <span style="color: var(--eco-brand); font-weight: 700;">${app.ram.avg} GB</span>
        </td>
        <td>
          <span style="color: var(--status-error); font-weight: 800;">${app.cpu.max}%</span>
          <span style="color: var(--text-muted); margin: 0 4px;">/</span>
          <span style="color: var(--status-error); font-weight: 800;">${app.ram.max} GB</span>
        </td>
        <td>
          <button type="button" class="btn-filter-app" data-filter-app-id="${escapeHtml(app.id)}">
            Filtrar no Gráfico
          </button>
        </td>
      </tr>
    `).join('');

    telemetryAppsTableBody.querySelectorAll('.btn-filter-app').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetApp = btn.getAttribute('data-filter-app-id');
        if (targetApp && telemetryAppSelect) {
          telemetryAppSelect.value = targetApp;
          currentAppId = targetApp;
          loadTelemetryData();
          const chosen = rows.find(r => r.id === targetApp);
          showToast({
            title: 'Aplicação Filtrada',
            message: `Visualizando histórico de ${chosen ? chosen.name : targetApp}.`,
            type: 'info',
            duration: 2500
          });
        }
      });
    });
  }

  function renderTelemetryChart(payload) {
    if (!telemetryCanvas || !payload) return;

    const pal = getEcoPalette();
    const ctx = telemetryCanvas.getContext('2d');
    const { labels, series, stats } = payload;
    const maxRamCapacity = stats.ram.capacityGB;

    const gradientCpu = ctx.createLinearGradient(0, 0, 0, 350);
    gradientCpu.addColorStop(0, pal.primaryFill);
    gradientCpu.addColorStop(1, 'rgba(87, 131, 30, 0.00)');

    const gradientRam = ctx.createLinearGradient(0, 0, 0, 350);
    gradientRam.addColorStop(0, pal.sageFill);
    gradientRam.addColorStop(1, 'rgba(43, 132, 94, 0.00)');

    const gradientUsers = ctx.createLinearGradient(0, 0, 0, 350);
    gradientUsers.addColorStop(0, pal.goldFill);
    gradientUsers.addColorStop(1, 'rgba(201, 138, 26, 0.00)');

    const datasets = [];
    const isUsersOnly = currentMetricMode === 'users';

    if (currentMetricMode === 'both' || currentMetricMode === 'cpu') {
      datasets.push({
        label: 'Uso de Processador (CPU %)',
        data: series.cpu,
        borderColor: pal.primary,
        backgroundColor: gradientCpu,
        borderWidth: 3,
        fill: true,
        tension: 0.38,
        pointRadius: 4,
        pointHoverRadius: 7,
        pointBackgroundColor: pal.primary,
        pointBorderColor: pal.surface,
        pointBorderWidth: 2,
        yAxisID: 'y'
      });
    }

    if (currentMetricMode === 'both' || currentMetricMode === 'ram') {
      datasets.push({
        label: 'Uso de Memória RAM (% alocada)',
        data: series.ramPct,
        borderColor: pal.sage,
        backgroundColor: gradientRam,
        borderWidth: 3,
        fill: true,
        tension: 0.38,
        pointRadius: 4,
        pointHoverRadius: 7,
        pointBackgroundColor: pal.sage,
        pointBorderColor: pal.surface,
        pointBorderWidth: 2,
        yAxisID: 'y'
      });
    }

    if (isUsersOnly) {
      datasets.push({
        label: 'Número de Usuários Ativos',
        data: series.users,
        borderColor: pal.gold,
        backgroundColor: gradientUsers,
        borderWidth: 3,
        fill: true,
        tension: 0.35,
        pointRadius: 4,
        pointHoverRadius: 7,
        pointBackgroundColor: pal.gold,
        pointBorderColor: pal.surface,
        pointBorderWidth: 2,
        yAxisID: 'y'
      });
    }

    const yAxisConfig = isUsersOnly
      ? {
          beginAtZero: true,
          suggestedMax: Math.max(100, Math.ceil((stats.users.max || 100) * 1.15)),
          grid: { color: pal.grid },
          ticks: {
            color: pal.gold,
            font: { weight: '600' },
            callback: (val) => `${val} usr`
          }
        }
      : {
          beginAtZero: true,
          max: 100,
          grid: { color: pal.grid },
          ticks: {
            color: pal.muted,
            font: { weight: '600' },
            stepSize: 20,
            callback: (val) => `${val}%`
          }
        };

    const tooltipCallback = (context) => {
      const value = context.parsed.y;
      const dataIndex = context.dataIndex;
      if (context.dataset.label.includes('CPU')) {
        return ` ⚡ CPU: ${value}% utilizado`;
      }
      if (context.dataset.label.includes('Usuários')) {
        return ` 👥 Usuários: ${Number(value).toLocaleString('pt-BR')} ativos`;
      }
      const gbVal = series.ramGB ? series.ramGB[dataIndex] : (value * maxRamCapacity / 100).toFixed(1);
      return ` 💾 RAM: ${value}% (${gbVal} GB / ${maxRamCapacity} GB)`;
    };

    if (telemetryChart) {
      telemetryChart.data.labels = labels;
      telemetryChart.data.datasets = datasets;
      telemetryChart.options.scales.y = yAxisConfig;
      telemetryChart.options.scales.x.grid.color = pal.gridSubtle;
      telemetryChart.options.scales.x.ticks.color = pal.text;
      telemetryChart.options.plugins.tooltip.backgroundColor = pal.tooltipBg;
      telemetryChart.options.plugins.tooltip.borderColor = pal.tooltipBorder;
      telemetryChart.options.plugins.tooltip.callbacks.label = tooltipCallback;
      telemetryChart.update();
      return;
    }

    telemetryChart = new Chart(telemetryCanvas, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: pal.tooltipBg,
            borderColor: pal.tooltipBorder,
            borderWidth: 1.5,
            titleFont: { size: 13, weight: 'bold' },
            titleColor: pal.tooltipTitle,
            bodyFont: { size: 12 },
            bodyColor: pal.tooltipBody,
            padding: 12,
            cornerRadius: 8,
            callbacks: { label: tooltipCallback }
          }
        },
        scales: {
          y: yAxisConfig,
          x: {
            grid: { color: pal.gridSubtle },
            ticks: { color: pal.text, font: { weight: '600' } }
          }
        }
      }
    });

    window.telemetryChartInstance = telemetryChart;
  }

  function applyTelemetryPayload(payload) {
    lastTelemetryPayload = payload;
    const { application, periodLabel, stats, live, applicationsTable, meta } = payload;

    // Badges do topo
    if (apiProviderBadge && meta) {
      const label = meta.provider === 'gaio'
        ? 'Gaio Oficial API'
        : `Public APIs${meta.weather ? ` • UEG ${meta.weather.temperatureC}°C` : ''}`;
      apiProviderBadge.textContent = label;
    }
    if (dbSamplesBadge && meta) {
      dbSamplesBadge.textContent = `SQLite • ${Number(meta.totalStoredSamples || 0).toLocaleString('pt-BR')} registros`;
    }

    // Cards CPU
    if (cpuStatMin) cpuStatMin.textContent = `${stats.cpu.min}%`;
    if (cpuStatAvg) cpuStatAvg.textContent = `${stats.cpu.avg}%`;
    if (cpuStatMax) cpuStatMax.textContent = `${stats.cpu.max}%`;

    // Cards RAM
    if (ramCapacityBadge) ramCapacityBadge.textContent = `Capacidade Total: ${stats.ram.capacityGB} GB`;
    if (ramStatMin) ramStatMin.textContent = `${stats.ram.min} GB`;
    if (ramStatMinPct) ramStatMinPct.textContent = `${stats.ram.minPct}% do total (${stats.ram.capacityGB} GB)`;
    if (ramStatAvg) ramStatAvg.textContent = `${stats.ram.avg} GB`;
    if (ramStatAvgPct) ramStatAvgPct.textContent = `${stats.ram.avgPct}% média calculada`;
    if (ramStatMax) ramStatMax.textContent = `${stats.ram.max} GB`;
    if (ramStatMaxPct) ramStatMaxPct.textContent = `${stats.ram.maxPct}% pico alocado`;

    // Cards Número de Usuários (Requisito: min, média, máximo)
    if (usersStatMin) usersStatMin.textContent = Number(stats.users.min).toLocaleString('pt-BR');
    if (usersStatAvg) usersStatAvg.textContent = Number(stats.users.avg).toLocaleString('pt-BR');
    if (usersStatMax) usersStatMax.textContent = Number(stats.users.max).toLocaleString('pt-BR');

    if (telemetryActiveFilterBadge) {
      telemetryActiveFilterBadge.textContent = `Filtro: ${periodLabel} • ${application.name}`;
    }
    if (chartActiveScopeText) {
      chartActiveScopeText.textContent = `Amostragem: ${periodLabel} • Aplicação: ${application.fullName}`;
    }

    if (healthScoreDesc && meta && meta.lastSyncAt) {
      const syncTime = new Date(meta.lastSyncAt).toLocaleTimeString('pt-BR');
      healthScoreDesc.textContent = `Última ingestão de APIs às ${syncTime} (${meta.provider.toUpperCase()}).`;
    }

    updateHardwareGauges({
      cpuPct: live.cpuPct,
      ramGB: live.ramGB,
      ramCapacityGB: stats.ram.capacityGB,
      temperatureC: live.temperatureC,
      requestsPerSec: live.requestsPerSec,
      usersOnline: live.usersOnline,
      uptimePct: live.uptimePct,
      healthScore: live.healthScore,
      swapUsedGB: live.swapUsedGB,
      swapTotalGB: live.swapTotalGB
    });

    renderApplicationsTable(applicationsTable);
    renderTelemetryChart(payload);
  }

  async function loadTelemetryData() {
    if (!window.PapagaioAPI) return;
    try {
      const payload = await window.PapagaioAPI.getTelemetryMetrics(currentAppId, currentPeriod);
      applyTelemetryPayload(payload);
    } catch (err) {
      console.error('[PAPAGaio] Falha ao buscar telemetria:', err);
      if (apiProviderBadge) apiProviderBadge.textContent = 'Backend Offline';
      showToast({
        title: 'Backend não encontrado',
        message: 'Execute "npm start" na pasta papagaio/ para conectar às APIs.',
        type: 'warning',
        duration: 6000
      });
    }
  }

  async function loadIngestionLogs() {
    if (!window.PapagaioAPI || !ingestionLogsTableBody) return;
    try {
      const res = await window.PapagaioAPI.getIngestionLogs(8);
      if (ingestionSummaryBadge && res.summary) {
        ingestionSummaryBadge.textContent =
          `${res.summary.totalRuns} execuções • ${Number(res.summary.totalRecords).toLocaleString('pt-BR')} registros ingeridos`;
      }
      if (!res.logs || res.logs.length === 0) {
        ingestionLogsTableBody.innerHTML = `
          <tr><td colspan="6" style="text-align:center; color: var(--text-muted);">Nenhuma ingestão registrada ainda.</td></tr>
        `;
        return;
      }

      ingestionLogsTableBody.innerHTML = res.logs.map(log => {
        const timeStr = new Date(log.created_at).toLocaleTimeString('pt-BR');
        const statusCls = log.status === 'success'
          ? 'status-success'
          : log.status === 'fallback'
            ? 'status-fallback'
            : 'status-error';

        return `
          <tr>
            <td style="white-space: nowrap; font-weight: 600;">${escapeHtml(timeStr)}</td>
            <td style="text-transform: uppercase; font-size: 0.78rem; font-weight: 700; color: var(--eco-brand);">${escapeHtml(log.domain)}</td>
            <td><span class="endpoint-code-pill">${escapeHtml(log.endpoint)}</span></td>
            <td><span class="ingestion-status-pill ${statusCls}">${escapeHtml(log.status)}</span></td>
            <td style="white-space: nowrap;">${log.latency_ms} ms</td>
            <td style="font-weight: 700; color: var(--eco-sage);">+${log.records_ingested}</td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      console.warn('[PAPAGaio] Erro ao carregar logs de ingestão:', err.message);
    }
  }

  // ==========================================================================
  // EVENTOS DE INTERAÇÃO DOS FILTROS E INGESTÃO MANUAL
  // ==========================================================================
  timeFilterButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      timeFilterButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const period = btn.getAttribute('data-period');
      if (period) {
        currentPeriod = period;
        loadTelemetryData();
      }
    });
  });

  if (telemetryAppSelect) {
    telemetryAppSelect.addEventListener('change', (e) => {
      currentAppId = e.target.value;
      loadTelemetryData();
    });
  }

  metricToggleButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      metricToggleButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.getAttribute('data-mode');
      if (mode) {
        currentMetricMode = mode;
        if (lastTelemetryPayload) {
          renderTelemetryChart(lastTelemetryPayload);
        }
      }
    });
  });

  async function triggerApiSync(domain = 'all', triggerBtn = null) {
    if (!window.PapagaioAPI) return;
    const originalText = triggerBtn ? triggerBtn.textContent : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = '⏳ Ingerindo APIs...';
    }

    try {
      const report = await window.PapagaioAPI.syncExternalApis(domain);
      await Promise.all([loadTelemetryData(), loadKanbanData(), loadIngestionLogs(), loadGaioUsers()]);

      const telCount = report.telemetry ? report.telemetry.recordsIngested : (report.recordsIngested || 0);
      const kanCount = report.kanban ? report.kanban.recordsIngested : 0;
      const syncMsg = domain === 'kanban'
        ? (report.cached
          ? `GAIO Bridge offline (${report.error}). Mantidas ${report.cachedTasks} tarefas em cache no SQLite.`
          : `Kanban atualizado com ${report.recordsIngested || kanCount} tarefas via ${report.provider === 'gaio' ? 'GAIO Bridge' : 'API externa'}.`)
        : `APIs sincronizadas (${report.provider}): +${telCount} métricas e ${kanCount} tarefas salvas no SQLite.`;

      showToast({
        title: report.cached ? 'Usando Cache SQLite' : 'Ingestão Concluída!',
        message: syncMsg,
        type: report.cached ? 'warning' : 'success',
        duration: 4000
      });
    } catch (err) {
      showToast({
        title: 'Erro na Ingestão',
        message: err.message || 'Não foi possível contactar o backend.',
        type: 'error'
      });
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = originalText;
      }
    }
  }

  if (btnLiveSimulate) {
    btnLiveSimulate.addEventListener('click', () => triggerApiSync('all', btnLiveSimulate));
  }
  if (btnSyncKanban) {
    btnSyncKanban.addEventListener('click', () => triggerApiSync('kanban', btnSyncKanban));
  }

  // ==========================================================================
  // MÓDULO DE USUÁRIOS GAIO (EXIBIÇÃO ABAIXO DO GRÁFICO DE MEMÓRIA VIA BACKEND)
  // ==========================================================================
  const gaioUsersCountBadge = document.getElementById('gaioUsersCountBadge');
  const gaioUsersSyncBadge = document.getElementById('gaioUsersSyncBadge');
  const gaioUsersSearchInput = document.getElementById('gaioUsersSearchInput');
  const btnSyncGaioUsers = document.getElementById('btnSyncGaioUsers');
  const btnToggleGaioAuthPanel = document.getElementById('btnToggleGaioAuthPanel');
  const gaioUsersAuthPanel = document.getElementById('gaioUsersAuthPanel');
  const gaioUsersStatusBanner = document.getElementById('gaioUsersStatusBanner');
  const gaioUsersNamesList = document.getElementById('gaioUsersNamesList');
  const gaioSessionInput = document.getElementById('gaioSessionInput');
  const btnAuthSyncGaioUsers = document.getElementById('btnAuthSyncGaioUsers');
  const gaioManualJsonInput = document.getElementById('gaioManualJsonInput');
  const btnIngestGaioJson = document.getElementById('btnIngestGaioJson');

  const gaioSummaryTotal = document.getElementById('gaioSummaryTotal');
  const gaioSummaryProfessors = document.getElementById('gaioSummaryProfessors');
  const gaioSummaryManagers = document.getElementById('gaioSummaryManagers');
  const gaioSummaryAbaDaniel = document.getElementById('gaioSummaryAbaDaniel');
  const gaioSummaryHistory = document.getElementById('gaioSummaryHistory');

  let cachedGaioUsers = [];

  function getUserInitials(name) {
    const parts = String(name || '').trim().split(/[\s._-]+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function renderGaioUsersList(users, filterTerm = '') {
    if (!gaioUsersNamesList) return;

    const query = String(filterTerm || '').trim().toLowerCase();
    const filtered = query
      ? users.filter(u => String(u.nome || '').toLowerCase().includes(query))
      : users;

    if (gaioUsersCountBadge) {
      gaioUsersCountBadge.textContent = query
        ? `${filtered.length} de ${users.length} usuário(s)`
        : `${users.length} usuário(s)`;
    }

    if (filtered.length === 0) {
      gaioUsersNamesList.innerHTML = users.length === 0
        ? '<div class="gaio-users-empty">Nenhum usuário armazenado no backend ainda.</div>'
        : `<div class="gaio-users-empty">Nenhum usuário encontrado com "${escapeHtml(filterTerm)}".</div>`;
      return;
    }

    gaioUsersNamesList.innerHTML = filtered.map(u => {
      const roleBadges = [];
      if (u.professor) roleBadges.push('<span class="gaio-role-badge role-prof">Professor</span>');
      if (u.isGlobalManager) roleBadges.push('<span class="gaio-role-badge role-mgr">Gestor</span>');
      if (u.abaDanielAccess) roleBadges.push('<span class="gaio-role-badge">Aba Daniel</span>');
      if (u.tasksCount > 0) roleBadges.push(`<span class="gaio-role-badge">${Number(u.tasksCount).toLocaleString('pt-BR')} tarefa(s)</span>`);

      const emailSub = u.email && u.email !== u.nome
        ? `<span title="${escapeHtml(u.email)}">${escapeHtml(u.email)}</span>`
        : '';

      return `
        <div class="gaio-user-name-item" role="listitem">
          <div class="gaio-user-avatar" aria-hidden="true">${escapeHtml(getUserInitials(u.nome))}</div>
          <div class="gaio-user-info">
            <span class="gaio-user-nome" title="${escapeHtml(u.email || u.nome)}">${escapeHtml(u.nome)}</span>
            <div class="gaio-user-meta">
              <span>#${escapeHtml(u.id)}</span>
              ${emailSub}
              ${roleBadges.join('')}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function applyGaioUsersPayload(payload) {
    if (!payload) return;

    cachedGaioUsers = Array.isArray(payload.users) ? payload.users : [];
    const summary = payload.summary || {};
    const history = payload.history || {};
    const sync = payload.sync || {};

    if (gaioSummaryTotal) gaioSummaryTotal.textContent = Number(summary.total ?? cachedGaioUsers.length).toLocaleString('pt-BR');
    if (gaioSummaryProfessors) gaioSummaryProfessors.textContent = Number(summary.professors || 0).toLocaleString('pt-BR');
    if (gaioSummaryManagers) gaioSummaryManagers.textContent = Number(summary.globalManagers || 0).toLocaleString('pt-BR');
    if (gaioSummaryAbaDaniel) gaioSummaryAbaDaniel.textContent = Number(summary.abaDanielAccess || 0).toLocaleString('pt-BR');
    if (gaioSummaryHistory) gaioSummaryHistory.textContent = Number(history.snapshotsCount || 0).toLocaleString('pt-BR');

    if (gaioUsersSyncBadge) {
      gaioUsersSyncBadge.className = 'ingestion-status-pill';
      if (sync.status === 'success') {
        gaioUsersSyncBadge.classList.add('status-success');
        gaioUsersSyncBadge.textContent = 'Sincronizado (GAIO Bridge)';
      } else if (sync.status === 'manual_ingest') {
        gaioUsersSyncBadge.classList.add('status-success');
        gaioUsersSyncBadge.textContent = 'JSON Persistido';
      } else if (sync.status === 'auth_required') {
        gaioUsersSyncBadge.classList.add('status-fallback');
        gaioUsersSyncBadge.textContent = `Auth HTTP ${sync.httpStatus || 401}`;
      } else if (sync.status === 'error') {
        gaioUsersSyncBadge.classList.add('status-error');
        gaioUsersSyncBadge.textContent = 'Erro de Conexão';
      } else {
        gaioUsersSyncBadge.classList.add('status-fallback');
        gaioUsersSyncBadge.textContent = cachedGaioUsers.length ? 'Cache SQLite' : 'Aguardando';
      }
    }

    if (gaioUsersStatusBanner) {
      if (sync.status === 'auth_required') {
        gaioUsersStatusBanner.classList.remove('hidden');
        gaioUsersStatusBanner.innerHTML = `
          <strong>Autenticação necessária na API externa (HTTP ${escapeHtml(sync.httpStatus || 401)}):</strong>
          O endpoint <code>${escapeHtml(payload.sourceUrl)}</code> retornou <em>${escapeHtml(sync.error || 'Acesso negado')}</em>.
          Configure <code>GAIO_SESSION_COOKIE</code> / <code>GAIO_API_TOKEN</code> no <code>.env</code> do backend ou informe sua sessão / JSON abaixo em <strong>🔑 Sessão / JSON</strong>.
        `;
      } else if (sync.status === 'error' && sync.error) {
        gaioUsersStatusBanner.classList.remove('hidden');
        gaioUsersStatusBanner.innerHTML = `
          <strong>Aviso do Backend ao consultar API Gaio:</strong> ${escapeHtml(sync.error)}.
          ${cachedGaioUsers.length > 0 ? 'Exibindo última lista salva no SQLite.' : ''}
        `;
      } else {
        gaioUsersStatusBanner.classList.add('hidden');
        gaioUsersStatusBanner.textContent = '';
      }
    }

    renderGaioUsersList(cachedGaioUsers, gaioUsersSearchInput ? gaioUsersSearchInput.value : '');
  }

  async function loadGaioUsers() {
    if (!window.PapagaioAPI || !gaioUsersNamesList) return;
    try {
      const payload = await window.PapagaioAPI.getGaioUsers();
      applyGaioUsersPayload(payload);
    } catch (err) {
      console.warn('[PAPAGaio] Erro ao carregar usuários Gaio do backend:', err.message);
      if (gaioUsersSyncBadge) {
        gaioUsersSyncBadge.className = 'ingestion-status-pill status-error';
        gaioUsersSyncBadge.textContent = 'Backend Offline';
      }
      if (gaioUsersNamesList) {
        gaioUsersNamesList.innerHTML = '<div class="gaio-users-empty">Conecte ao backend ("npm start") para carregar os usuários do SQLite.</div>';
      }
    }
  }

  if (gaioUsersSearchInput) {
    gaioUsersSearchInput.addEventListener('input', () => {
      renderGaioUsersList(cachedGaioUsers, gaioUsersSearchInput.value);
    });
  }

  if (btnToggleGaioAuthPanel && gaioUsersAuthPanel) {
    btnToggleGaioAuthPanel.addEventListener('click', () => {
      const isHidden = gaioUsersAuthPanel.classList.toggle('hidden');
      btnToggleGaioAuthPanel.setAttribute('aria-expanded', String(!isHidden));
    });
  }

  if (btnSyncGaioUsers) {
    btnSyncGaioUsers.addEventListener('click', async () => {
      if (!window.PapagaioAPI) return;
      const original = btnSyncGaioUsers.textContent;
      btnSyncGaioUsers.disabled = true;
      btnSyncGaioUsers.textContent = '⏳ Buscando...';
      try {
        const payload = await window.PapagaioAPI.syncGaioUsers();
        applyGaioUsersPayload(payload);
        loadIngestionLogs();

        if (payload.sync && payload.sync.status === 'success') {
          showToast({
            title: 'Usuários Sincronizados!',
            message: `${payload.total} usuário(s) carregado(s) via backend e salvos no SQLite.`,
            type: 'success',
            duration: 3500
          });
        } else {
          if (gaioUsersAuthPanel && payload.sync?.status === 'auth_required') {
            gaioUsersAuthPanel.classList.remove('hidden');
            if (btnToggleGaioAuthPanel) btnToggleGaioAuthPanel.setAttribute('aria-expanded', 'true');
          }
          showToast({
            title: 'Sincronização com Aviso',
            message: (payload.sync && payload.sync.error) || 'Não foi possível autenticar na API externa.',
            type: 'warning',
            duration: 4500
          });
        }
      } catch (err) {
        showToast({
          title: 'Erro ao sincronizar usuários',
          message: err.message || 'Falha de comunicação com o backend.',
          type: 'error'
        });
      } finally {
        btnSyncGaioUsers.disabled = false;
        btnSyncGaioUsers.textContent = original;
      }
    });
  }

  if (btnAuthSyncGaioUsers) {
    btnAuthSyncGaioUsers.addEventListener('click', async () => {
      if (!window.PapagaioAPI || !gaioSessionInput) return;
      const rawAuth = gaioSessionInput.value.trim();
      if (!rawAuth) {
        showToast({
          title: 'Credencial vazia',
          message: 'Informe o cookie SESSION=... ou o Bearer Token da sua sessão Gaio.',
          type: 'warning'
        });
        return;
      }

      const isBearer = rawAuth.toLowerCase().startsWith('bearer ') || (rawAuth.split('.').length === 3 && !rawAuth.includes('='));
      const authOptions = isBearer
        ? { bearerToken: rawAuth }
        : { sessionCookie: rawAuth };

      btnAuthSyncGaioUsers.disabled = true;
      try {
        const payload = await window.PapagaioAPI.syncGaioUsers(authOptions);
        applyGaioUsersPayload(payload);
        loadIngestionLogs();

        if (payload.sync && payload.sync.status === 'success') {
          gaioSessionInput.value = '';
          if (gaioUsersAuthPanel) gaioUsersAuthPanel.classList.add('hidden');
          if (btnToggleGaioAuthPanel) btnToggleGaioAuthPanel.setAttribute('aria-expanded', 'false');
          showToast({
            title: 'Usuários Gaio Carregados!',
            message: `${payload.total} nome(s) salvo(s) no banco SQLite pelo backend.`,
            type: 'success',
            duration: 4000
          });
        } else {
          showToast({
            title: 'Falha na autenticação externa',
            message: (payload.sync && payload.sync.error) || 'A API externa recusou a credencial.',
            type: 'error'
          });
        }
      } catch (err) {
        showToast({
          title: 'Erro de comunicação',
          message: err.message,
          type: 'error'
        });
      } finally {
        btnAuthSyncGaioUsers.disabled = false;
      }
    });
  }

  if (btnIngestGaioJson) {
    btnIngestGaioJson.addEventListener('click', async () => {
      if (!window.PapagaioAPI || !gaioManualJsonInput) return;
      const rawText = gaioManualJsonInput.value.trim();
      if (!rawText) {
        showToast({
          title: 'JSON vazio',
          message: 'Cole o array JSON retornado pela API antes de salvar.',
          type: 'warning'
        });
        return;
      }

      let parsedJson;
      try {
        parsedJson = JSON.parse(rawText);
      } catch (_err) {
        showToast({
          title: 'JSON inválido',
          message: 'Verifique a sintaxe do JSON colado (deve ser um array válido).',
          type: 'error'
        });
        return;
      }

      btnIngestGaioJson.disabled = true;
      try {
        const payload = await window.PapagaioAPI.ingestGaioUsersJson(parsedJson);
        applyGaioUsersPayload(payload);
        loadIngestionLogs();
        gaioManualJsonInput.value = '';
        if (gaioUsersAuthPanel) gaioUsersAuthPanel.classList.add('hidden');
        if (btnToggleGaioAuthPanel) btnToggleGaioAuthPanel.setAttribute('aria-expanded', 'false');
        showToast({
          title: 'Usuários Ingeridos no Backend!',
          message: `${payload.recordsIngested} nome(s) persistido(s) no SQLite (pronto para histórico).`,
          type: 'success',
          duration: 4000
        });
      } catch (err) {
        showToast({
          title: 'Erro ao ingerir JSON',
          message: err.message,
          type: 'error'
        });
      } finally {
        btnIngestGaioJson.disabled = false;
      }
    });
  }

  // ==========================================================================
  // MÓDULO EMA (PORTAS DO PAPAGAIO NO EMA — VIA BACKEND /api/ema/*)
  // ==========================================================================
  const emaSyncStatusBadge = document.getElementById('emaSyncStatusBadge');
  const emaGeneratedAtBadge = document.getElementById('emaGeneratedAtBadge');
  const btnSyncEma = document.getElementById('btnSyncEma');
  const emaStatusBanner = document.getElementById('emaStatusBanner');

  const emaKpiAguardando = document.getElementById('emaKpiAguardando');
  const emaKpiEmAnalise = document.getElementById('emaKpiEmAnalise');
  const emaKpiEmDiligencia = document.getElementById('emaKpiEmDiligencia');
  const emaKpiAprovadas = document.getElementById('emaKpiAprovadas');
  const emaKpiRecusadas = document.getElementById('emaKpiRecusadas');
  const emaKpiApagadas = document.getElementById('emaKpiApagadas');

  const emaStatTotalDemandas = document.getElementById('emaStatTotalDemandas');
  const emaStatTaxaAprovacao = document.getElementById('emaStatTaxaAprovacao');
  const emaStatAvgLeadTime = document.getElementById('emaStatAvgLeadTime');
  const emaStatLeadByNat = document.getElementById('emaStatLeadByNat');
  const emaStatAvgGrade = document.getElementById('emaStatAvgGrade');
  const emaStatHistoryCount = document.getElementById('emaStatHistoryCount');
  const emaNatAprovTI = document.getElementById('emaNatAprovTI');
  const emaNatAprovTCC = document.getElementById('emaNatAprovTCC');
  const emaNatReprovSplit = document.getElementById('emaNatReprovSplit');

  const emaAprovadasCountBadge = document.getElementById('emaAprovadasCountBadge');
  const emaAprovadasNaturezaFilter = document.getElementById('emaAprovadasNaturezaFilter');
  const emaAprovadasSearchInput = document.getElementById('emaAprovadasSearchInput');
  const emaAprovadasTableBody = document.getElementById('emaAprovadasTableBody');

  const emaEncerradasCountBadge = document.getElementById('emaEncerradasCountBadge');
  const emaEncerradasTipoFilter = document.getElementById('emaEncerradasTipoFilter');
  const emaEncerradasNaturezaFilter = document.getElementById('emaEncerradasNaturezaFilter');
  const emaEncerradasTableBody = document.getElementById('emaEncerradasTableBody');

  let emaStatusDonutChart = null;
  let emaEvolutionLineChart = null;
  let emaMonthlyBarChart = null;
  let emaGradesBarChart = null;

  function formatUtcToLocal(iso) {
    if (!iso) return '--';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatDurationHours(hours) {
    if (hours === null || hours === undefined || !Number.isFinite(Number(hours))) return '--';
    const h = Number(hours);
    if (h < 24) return `${h.toFixed(1).replace('.', ',')} h`;
    const days = h / 24;
    return `${days.toFixed(1).replace('.', ',')} d (${Math.round(h)} h)`;
  }

  function renderNaturezaPill(nat) {
    if (nat === 'TI') return '<span class="ema-natureza-badge nat-ti">TI</span>';
    if (nat === 'TCC') return '<span class="ema-natureza-badge nat-tcc">TCC</span>';
    return '<span class="ema-natureza-badge nat-none">Não informada</span>';
  }

  function renderEmaCharts(payload) {
    lastEmaPayload = payload;
    const pal = getEcoPalette();
    const resumo = payload.resumo || {};
    const history = Array.isArray(payload.history) ? payload.history : [];
    const analytics = payload.analytics || {};

    // 1. Doughnut das 6 situações
    const donutCanvas = document.getElementById('emaStatusDonutChart');
    if (donutCanvas) {
      const statusLabels = ['Aguardando Análise', 'Em Análise', 'Em Diligência', 'Aprovadas', 'Recusadas', 'Apagadas'];
      const statusValues = [
        resumo.aguardandoAnalise || 0,
        resumo.emAnalise || 0,
        resumo.emDiligencia || 0,
        resumo.aprovadas || 0,
        resumo.recusadas || 0,
        resumo.apagadas || 0
      ];
      const statusColors = [pal.primary, pal.teal, pal.gold, pal.sage, pal.danger, pal.slate];

      if (emaStatusDonutChart) {
        emaStatusDonutChart.data.datasets[0].data = statusValues;
        emaStatusDonutChart.update();
      } else {
        emaStatusDonutChart = new Chart(donutCanvas, {
          type: 'doughnut',
          data: {
            labels: statusLabels,
            datasets: [{
              data: statusValues,
              backgroundColor: statusColors,
              borderColor: pal.surface,
              borderWidth: 2,
              hoverOffset: 6
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '62%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: { color: pal.text, boxWidth: 12, padding: 12, font: { size: 11, weight: '600' } }
              }
            }
          }
        });
      }
    }

    // 2. Evolução Histórica (Em Análise, Em Diligência, Aguardando)
    const evoCanvas = document.getElementById('emaEvolutionLineChart');
    if (evoCanvas) {
      const evoLabels = history.map(h => {
        const d = new Date(h.geradoEm || h.recordedAt);
        return Number.isNaN(d.getTime())
          ? ''
          : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      });
      const evoQueue = history.map(h => h.aguardandoAnalise || 0);
      const evoAnalise = history.map(h => h.emAnalise || 0);
      const evoDilig = history.map(h => h.emDiligencia || 0);

      if (emaEvolutionLineChart) {
        emaEvolutionLineChart.data.labels = evoLabels;
        emaEvolutionLineChart.data.datasets[0].data = evoQueue;
        emaEvolutionLineChart.data.datasets[1].data = evoAnalise;
        emaEvolutionLineChart.data.datasets[2].data = evoDilig;
        emaEvolutionLineChart.update();
      } else {
        emaEvolutionLineChart = new Chart(evoCanvas, {
          type: 'line',
          data: {
            labels: evoLabels,
            datasets: [
              {
                label: 'Aguardando Análise',
                data: evoQueue,
                borderColor: pal.primary,
                backgroundColor: pal.primaryFill,
                borderWidth: 2.5,
                tension: 0.3,
                fill: true,
                pointRadius: 3
              },
              {
                label: 'Em Análise',
                data: evoAnalise,
                borderColor: pal.sage,
                backgroundColor: pal.sageFill,
                borderWidth: 2.5,
                tension: 0.3,
                fill: true,
                pointRadius: 3
              },
              {
                label: 'Em Diligência',
                data: evoDilig,
                borderColor: pal.gold,
                backgroundColor: pal.goldFill,
                borderWidth: 2.5,
                tension: 0.3,
                fill: true,
                pointRadius: 3
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'bottom',
                labels: { color: pal.text, boxWidth: 12, padding: 12, font: { size: 11, weight: '600' } }
              }
            },
            scales: {
              y: {
                beginAtZero: true,
                ticks: { color: pal.muted, precision: 0 },
                grid: { color: pal.grid }
              },
              x: {
                ticks: { color: pal.text, maxTicksLimit: 8 },
                grid: { color: pal.gridSubtle }
              }
            }
          }
        });
      }
    }

    // 3. Série Mensal (Aprovadas, Reprovadas e Canceladas por mês)
    const monthlyCanvas = document.getElementById('emaMonthlyBarChart');
    if (monthlyCanvas) {
      const monthly = analytics.monthly || { labels: [], aprovadas: [], reprovadas: [], canceladas: [] };
      if (emaMonthlyBarChart) {
        emaMonthlyBarChart.data.labels = monthly.labels;
        emaMonthlyBarChart.data.datasets[0].data = monthly.aprovadas;
        emaMonthlyBarChart.data.datasets[1].data = monthly.reprovadas;
        emaMonthlyBarChart.data.datasets[2].data = monthly.canceladas;
        emaMonthlyBarChart.update();
      } else {
        emaMonthlyBarChart = new Chart(monthlyCanvas, {
          type: 'bar',
          data: {
            labels: monthly.labels,
            datasets: [
              { label: 'Aprovadas', data: monthly.aprovadas, backgroundColor: pal.primary, borderRadius: 4 },
              { label: 'Reprovadas', data: monthly.reprovadas, backgroundColor: pal.danger, borderRadius: 4 },
              { label: 'Canceladas', data: monthly.canceladas, backgroundColor: pal.slate, borderRadius: 4 }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: {
                position: 'bottom',
                labels: { color: pal.text, boxWidth: 12, padding: 12, font: { size: 11, weight: '600' } }
              }
            },
            scales: {
              y: {
                beginAtZero: true,
                ticks: { color: pal.muted, precision: 0 },
                grid: { color: pal.grid }
              },
              x: {
                ticks: { color: pal.text },
                grid: { display: false }
              }
            }
          }
        });
      }
    }

    // 4. Distribuição de Notas das Recusadas (< 4,0)
    const gradesCanvas = document.getElementById('emaGradesBarChart');
    if (gradesCanvas) {
      const buckets = (analytics.rejectedGrades && analytics.rejectedGrades.buckets) || [];
      const labels = buckets.map(b => b.label);
      const counts = buckets.map(b => b.count);

      if (emaGradesBarChart) {
        emaGradesBarChart.data.labels = labels;
        emaGradesBarChart.data.datasets[0].data = counts;
        emaGradesBarChart.update();
      } else {
        emaGradesBarChart = new Chart(gradesCanvas, {
          type: 'bar',
          data: {
            labels,
            datasets: [{
              label: 'Demandas recusadas',
              data: counts,
              backgroundColor: [pal.danger, '#D96B43', pal.warning, pal.gold],
              borderRadius: 6
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              y: {
                beginAtZero: true,
                ticks: { color: pal.muted, precision: 0 },
                grid: { color: pal.grid }
              },
              x: {
                ticks: { color: pal.text, font: { weight: '600' } },
                grid: { display: false }
              }
            }
          }
        });
      }
    }
  }

  function applyEmaDashboardPayload(payload) {
    if (!payload) return;

    const resumo = payload.resumo || {};
    const analytics = payload.analytics || {};
    const counts = payload.counts || {};
    const sync = payload.sync || {};

    if (emaKpiAguardando) emaKpiAguardando.textContent = Number(resumo.aguardandoAnalise || 0).toLocaleString('pt-BR');
    if (emaKpiEmAnalise) emaKpiEmAnalise.textContent = Number(resumo.emAnalise || 0).toLocaleString('pt-BR');
    if (emaKpiEmDiligencia) emaKpiEmDiligencia.textContent = Number(resumo.emDiligencia || 0).toLocaleString('pt-BR');
    if (emaKpiAprovadas) emaKpiAprovadas.textContent = Number(resumo.aprovadas || 0).toLocaleString('pt-BR');
    if (emaKpiRecusadas) emaKpiRecusadas.textContent = Number(resumo.recusadas || 0).toLocaleString('pt-BR');
    if (emaKpiApagadas) emaKpiApagadas.textContent = Number(resumo.apagadas || 0).toLocaleString('pt-BR');

    if (emaGeneratedAtBadge) {
      emaGeneratedAtBadge.textContent = resumo.geradoEm
        ? `Leitura EMA: ${formatUtcToLocal(resumo.geradoEm)}`
        : 'Aguardando 1ª leitura';
    }

    if (emaStatTotalDemandas) emaStatTotalDemandas.textContent = Number(analytics.totalDemandas || 0).toLocaleString('pt-BR');
    if (emaStatTaxaAprovacao) {
      emaStatTaxaAprovacao.textContent = analytics.taxaAprovacaoPct !== null && analytics.taxaAprovacaoPct !== undefined
        ? `${String(analytics.taxaAprovacaoPct).replace('.', ',')}%`
        : '--';
    }

    const lead = analytics.approvalLeadTime || {};
    if (emaStatAvgLeadTime) {
      emaStatAvgLeadTime.textContent = lead.avgHours !== null && lead.avgHours !== undefined
        ? formatDurationHours(lead.avgHours)
        : '--';
    }
    if (emaStatLeadByNat) {
      const tiMed = lead.byNatureza?.TI?.medianHours;
      const tccMed = lead.byNatureza?.TCC?.medianHours;
      emaStatLeadByNat.textContent = `${tiMed != null ? formatDurationHours(tiMed) : '--'} / ${tccMed != null ? formatDurationHours(tccMed) : '--'}`;
    }

    const grades = analytics.rejectedGrades || {};
    if (emaStatAvgGrade) {
      emaStatAvgGrade.textContent = grades.avg !== null && grades.avg !== undefined
        ? `${Number(grades.avg).toFixed(2).replace('.', ',')} (${grades.count} nota${grades.count === 1 ? '' : 's'})`
        : '--';
    }
    if (emaStatHistoryCount) emaStatHistoryCount.textContent = Number(counts.historySnapshots || 0).toLocaleString('pt-BR');

    const byNat = analytics.byNatureza || {};
    if (emaNatAprovTI) emaNatAprovTI.textContent = Number(byNat.aprovadas?.TI || 0).toLocaleString('pt-BR');
    if (emaNatAprovTCC) emaNatAprovTCC.textContent = Number(byNat.aprovadas?.TCC || 0).toLocaleString('pt-BR');
    if (emaNatReprovSplit) {
      emaNatReprovSplit.textContent = `${Number(byNat.reprovadas?.TI || 0)} / ${Number(byNat.reprovadas?.TCC || 0)}`;
    }

    if (emaSyncStatusBadge) {
      emaSyncStatusBadge.className = 'ingestion-status-pill';
      if (sync.status === 'success') {
        emaSyncStatusBadge.classList.add('status-success');
        emaSyncStatusBadge.textContent = 'Sincronizado (EMA)';
      } else if (sync.status === 'manual_ingest') {
        emaSyncStatusBadge.classList.add('status-success');
        emaSyncStatusBadge.textContent = 'JSON Persistido';
      } else if (!payload.tokenConfigured || sync.status === 'unconfigured') {
        emaSyncStatusBadge.classList.add('status-fallback');
        emaSyncStatusBadge.textContent = 'Token Pendente (.env)';
      } else if (sync.status === 'auth_error') {
        emaSyncStatusBadge.classList.add('status-error');
        emaSyncStatusBadge.textContent = 'Token Inválido (401)';
      } else if (sync.status === 'rate_limited') {
        emaSyncStatusBadge.classList.add('status-fallback');
        emaSyncStatusBadge.textContent = 'Limite API (429)';
      } else if (sync.status === 'service_unavailable') {
        emaSyncStatusBadge.classList.add('status-fallback');
        emaSyncStatusBadge.textContent = 'EMA Indisponível (503)';
      } else if (sync.status === 'error') {
        emaSyncStatusBadge.classList.add('status-error');
        emaSyncStatusBadge.textContent = 'Erro de Conexão';
      } else {
        emaSyncStatusBadge.classList.add('status-fallback');
        emaSyncStatusBadge.textContent = payload.hasData ? 'Cache SQLite' : 'Pronto para Sincronizar';
      }
    }

    if (emaStatusBanner) {
      if (!payload.tokenConfigured && sync.status !== 'manual_ingest') {
        emaStatusBanner.classList.remove('hidden');
        emaStatusBanner.innerHTML = `
          <strong>Configuração do Token do EMA (somente no servidor):</strong>
          Defina <code>EMA_API_TOKEN</code> (ou <code>PAPAGAIO_TOKEN</code>) no arquivo <code>.env</code> do backend e reinicie o servidor para ler <code>${escapeHtml(payload.sourceUrl)}</code>.
          Por segurança, o token do EMA nunca é enviado ou armazenado no navegador.
        `;
      } else if (sync.error && ['auth_error', 'rate_limited', 'service_unavailable', 'error'].includes(sync.status)) {
        emaStatusBanner.classList.remove('hidden');
        emaStatusBanner.innerHTML = `
          <strong>Aviso na integração com o EMA${sync.httpStatus ? ` (HTTP ${escapeHtml(sync.httpStatus)})` : ''}:</strong>
          ${escapeHtml(sync.error)}
          ${payload.hasData ? ' Exibindo último snapshot salvo no SQLite.' : ''}
        `;
      } else {
        emaStatusBanner.classList.add('hidden');
        emaStatusBanner.textContent = '';
      }
    }

    renderEmaCharts(payload);
  }

  function renderEmaAprovadasTable(items) {
    if (!emaAprovadasTableBody) return;
    if (emaAprovadasCountBadge) {
      emaAprovadasCountBadge.textContent = `${items.length} aprovada${items.length === 1 ? '' : 's'}`;
    }

    if (!items.length) {
      emaAprovadasTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-muted);">Nenhuma demanda aprovada encontrada para os filtros atuais.</td></tr>';
      return;
    }

    emaAprovadasTableBody.innerHTML = items.map(item => `
      <tr>
        <td style="font-weight: 700; color: var(--eco-brand); white-space: nowrap;">#${escapeHtml(item.id)}</td>
        <td><span class="gaio-task-title-main">${escapeHtml(item.nome)}</span></td>
        <td>${renderNaturezaPill(item.natureza)}</td>
        <td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(formatUtcToLocal(item.criadaEm))}</td>
        <td style="white-space: nowrap; font-size: 0.8rem; color: var(--eco-sage); font-weight: 600;">${escapeHtml(formatUtcToLocal(item.aprovadaEm))}</td>
        <td style="white-space: nowrap; font-size: 0.82rem; font-weight: 600;">${escapeHtml(formatDurationHours(item.leadTimeHours))}</td>
      </tr>
    `).join('');
  }

  function renderEmaEncerradasTable(items) {
    if (!emaEncerradasTableBody) return;
    if (emaEncerradasCountBadge) {
      emaEncerradasCountBadge.textContent = `${items.length} encerrada${items.length === 1 ? '' : 's'}`;
    }

    if (!items.length) {
      emaEncerradasTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-muted);">Nenhuma demanda encerrada encontrada para os filtros atuais.</td></tr>';
      return;
    }

    emaEncerradasTableBody.innerHTML = items.map(item => {
      const isReprovada = item.encerramento === 'REPROVADA';
      const statusPill = isReprovada
        ? '<span class="ingestion-status-pill status-error">REPROVADA</span>'
        : '<span class="ingestion-status-pill status-fallback">CANCELADA</span>';
      const notaCell = item.nota !== null && item.nota !== undefined
        ? `<strong style="color: var(--status-error);">${Number(item.nota).toFixed(1).replace('.', ',')}</strong>`
        : '<span style="color: var(--text-muted);">--</span>';

      return `
        <tr>
          <td style="font-weight: 700; color: var(--text-muted); white-space: nowrap;">#${escapeHtml(item.id)}</td>
          <td>${statusPill}</td>
          <td>${renderNaturezaPill(item.natureza)}</td>
          <td style="white-space: nowrap;">${notaCell}</td>
          <td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(formatUtcToLocal(item.criadaEm))}</td>
          <td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-secondary);">${escapeHtml(formatUtcToLocal(item.encerradaEm))}</td>
        </tr>
      `;
    }).join('');
  }

  async function loadEmaAprovadas() {
    if (!window.PapagaioAPI || !emaAprovadasTableBody) return;
    try {
      const filters = { limit: 200 };
      if (emaAprovadasNaturezaFilter && emaAprovadasNaturezaFilter.value) {
        filters.natureza = emaAprovadasNaturezaFilter.value;
      }
      if (emaAprovadasSearchInput && emaAprovadasSearchInput.value.trim()) {
        filters.search = emaAprovadasSearchInput.value.trim();
      }
      const res = await window.PapagaioAPI.getEmaAprovadas(filters);
      renderEmaAprovadasTable(res.items || []);
    } catch (err) {
      console.warn('[PAPAGaio] Erro ao carregar aprovadas do EMA:', err.message);
    }
  }

  async function loadEmaEncerradas() {
    if (!window.PapagaioAPI || !emaEncerradasTableBody) return;
    try {
      const filters = { limit: 200 };
      if (emaEncerradasTipoFilter && emaEncerradasTipoFilter.value) {
        filters.encerramento = emaEncerradasTipoFilter.value;
      }
      if (emaEncerradasNaturezaFilter && emaEncerradasNaturezaFilter.value) {
        filters.natureza = emaEncerradasNaturezaFilter.value;
      }
      const res = await window.PapagaioAPI.getEmaEncerradas(filters);
      renderEmaEncerradasTable(res.items || []);
    } catch (err) {
      console.warn('[PAPAGaio] Erro ao carregar encerradas do EMA:', err.message);
    }
  }

  async function loadEmaDashboard() {
    if (!window.PapagaioAPI) return;
    try {
      const payload = await window.PapagaioAPI.getEmaDashboard();
      applyEmaDashboardPayload(payload);
      await Promise.all([loadEmaAprovadas(), loadEmaEncerradas()]);
    } catch (err) {
      console.warn('[PAPAGaio] Erro ao carregar painel do EMA:', err.message);
    }
  }

  if (emaAprovadasNaturezaFilter) emaAprovadasNaturezaFilter.addEventListener('change', loadEmaAprovadas);
  if (emaAprovadasSearchInput) {
    let emaSearchTimer = null;
    emaAprovadasSearchInput.addEventListener('input', () => {
      clearTimeout(emaSearchTimer);
      emaSearchTimer = setTimeout(loadEmaAprovadas, 220);
    });
  }
  if (emaEncerradasTipoFilter) emaEncerradasTipoFilter.addEventListener('change', loadEmaEncerradas);
  if (emaEncerradasNaturezaFilter) emaEncerradasNaturezaFilter.addEventListener('change', loadEmaEncerradas);

  if (btnSyncEma) {
    btnSyncEma.addEventListener('click', async () => {
      if (!window.PapagaioAPI) return;
      const original = btnSyncEma.textContent;
      btnSyncEma.disabled = true;
      btnSyncEma.textContent = '⏳ Sincronizando EMA...';
      try {
        const payload = await window.PapagaioAPI.syncEma();
        applyEmaDashboardPayload(payload);
        await Promise.all([loadEmaAprovadas(), loadEmaEncerradas(), loadIngestionLogs()]);

        if (payload.ok) {
          showToast({
            title: 'EMA Sincronizado!',
            message: `${payload.counts?.aprovadasStored || 0} aprovada(s) e ${payload.counts?.encerradasStored || 0} encerrada(s) atualizadas no SQLite.`,
            type: 'success',
            duration: 4000
          });
        } else {
          showToast({
            title: 'Sincronização EMA com Aviso',
            message: payload.error || payload.sync?.error || 'Verifique a configuração do EMA no servidor.',
            type: 'warning',
            duration: 5000
          });
        }
      } catch (err) {
        showToast({
          title: 'Erro ao sincronizar EMA',
          message: err.message || 'Falha de comunicação com o backend.',
          type: 'error'
        });
      } finally {
        btnSyncEma.disabled = false;
        btnSyncEma.textContent = original;
      }
    });
  }

  // ==========================================================================
  // MÓDULO SABIÁ (CONTRATO DE MONITORAMENTO 1.0.0 — VIA BACKEND /api/sabia/*)
  // ==========================================================================
  const sabiaHealthBadge = document.getElementById('sabiaHealthBadge');
  const sabiaVersionBadge = document.getElementById('sabiaVersionBadge');
  const sabiaLatencyBadge = document.getElementById('sabiaLatencyBadge');
  const sabiaSyncBadge = document.getElementById('sabiaSyncBadge');
  const btnSyncSabia = document.getElementById('btnSyncSabia');
  const sabiaStatusBanner = document.getElementById('sabiaStatusBanner');

  const sabiaMetaCheckedAt = document.getElementById('sabiaMetaCheckedAt');
  const sabiaMetaColetadoEm = document.getElementById('sabiaMetaColetadoEm');
  const sabiaMetaPrimeiroEvento = document.getElementById('sabiaMetaPrimeiroEvento');
  const sabiaMetaSnapshotsCount = document.getElementById('sabiaMetaSnapshotsCount');
  const sabiaMetaChecksCount = document.getElementById('sabiaMetaChecksCount');

  const sabiaTotUsuarios = document.getElementById('sabiaTotUsuarios');
  const sabiaTotHabilitadas = document.getElementById('sabiaTotHabilitadas');
  const sabiaTotSessao = document.getElementById('sabiaTotSessao');
  const sabiaTotProjetos = document.getElementById('sabiaTotProjetos');
  const sabiaTotItensAtivos = document.getElementById('sabiaTotItensAtivos');
  const sabiaTotItensArquivados = document.getElementById('sabiaTotItensArquivados');
  const sabiaTotVersoes = document.getElementById('sabiaTotVersoes');
  const sabiaTotVinculos = document.getElementById('sabiaTotVinculos');

  const sabiaRollingWindowsBody = document.getElementById('sabiaRollingWindowsBody');
  const sabiaImportsTotalBadge = document.getElementById('sabiaImportsTotalBadge');
  const sabiaJvmUptimeBadge = document.getElementById('sabiaJvmUptimeBadge');
  const sabiaHttpTotalReq = document.getElementById('sabiaHttpTotalReq');
  const sabiaHttpInicio = document.getElementById('sabiaHttpInicio');
  const sabiaHttpTempoTotal = document.getElementById('sabiaHttpTempoTotal');
  const sabiaHttpAvgDelta = document.getElementById('sabiaHttpAvgDelta');
  const sabiaHttpRestarts = document.getElementById('sabiaHttpRestarts');

  const sabiaStorageModoBadge = document.getElementById('sabiaStorageModoBadge');
  const sabiaStorageQuotaText = document.getElementById('sabiaStorageQuotaText');
  const sabiaStorageBarFill = document.getElementById('sabiaStorageBarFill');
  const sabiaStorageUsado = document.getElementById('sabiaStorageUsado');
  const sabiaStorageReservado = document.getElementById('sabiaStorageReservado');
  const sabiaStorageLegado = document.getElementById('sabiaStorageLegado');
  const sabiaObjDedup = document.getElementById('sabiaObjDedup');
  const sabiaObjUnicos = document.getElementById('sabiaObjUnicos');
  const sabiaObjGzip = document.getElementById('sabiaObjGzip');
  const sabiaObjZstd = document.getElementById('sabiaObjZstd');

  const sabiaR2MesBadge = document.getElementById('sabiaR2MesBadge');
  const sabiaR2Content = document.getElementById('sabiaR2Content');
  const sabiaR2EmptyNote = document.getElementById('sabiaR2EmptyNote');
  const sabiaR2ClassAText = document.getElementById('sabiaR2ClassAText');
  const sabiaR2ClassABar = document.getElementById('sabiaR2ClassABar');
  const sabiaR2ClassBText = document.getElementById('sabiaR2ClassBText');
  const sabiaR2ClassBBar = document.getElementById('sabiaR2ClassBBar');

  let sabiaImportsChart = null;
  let sabiaHttpStatusChart = null;
  let sabiaLatencyChart = null;

  function formatLogicalBytes(bytes) {
    if (bytes === null || bytes === undefined || !Number.isFinite(Number(bytes))) return '--';
    const num = Number(bytes);
    if (num === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const idx = Math.min(units.length - 1, Math.floor(Math.log(Math.abs(num)) / Math.log(1024)));
    const val = num / Math.pow(1024, idx);
    return `${val.toFixed(idx === 0 ? 0 : 2).replace('.', ',')} ${units[idx]}`;
  }

  function formatUptimeSeconds(totalSeconds) {
    if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(Number(totalSeconds))) return '--';
    let s = Math.max(0, Math.floor(Number(totalSeconds)));
    const d = Math.floor(s / 86400);
    s %= 86400;
    const h = Math.floor(s / 3600);
    s %= 3600;
    const m = Math.floor(s / 60);
    const sec = s % 60;
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m ${sec}s`;
    if (m > 0) return `${m}m ${sec}s`;
    return `${sec}s`;
  }

  function renderSabiaCharts(payload) {
    lastSabiaPayload = payload;
    const pal = getEcoPalette();
    const m = payload.metrics;
    const analytics = payload.analytics || {};

    // 1. Importações por estado (Doughnut)
    const impCanvas = document.getElementById('sabiaImportsChart');
    if (impCanvas) {
      const imp = m?.importacoes || { pendentes: 0, processando: 0, concluidas: 0, recusadas: 0, falhas_temporarias: 0 };
      const impValues = [
        imp.pendentes || 0,
        imp.processando || 0,
        imp.concluidas || 0,
        imp.recusadas || 0,
        imp.falhas_temporarias || 0
      ];
      if (sabiaImportsChart) {
        sabiaImportsChart.data.datasets[0].data = impValues;
        sabiaImportsChart.update();
      } else {
        sabiaImportsChart = new Chart(impCanvas, {
          type: 'doughnut',
          data: {
            labels: ['Pendentes', 'Processando', 'Concluídas', 'Recusadas', 'Falhas Temporárias'],
            datasets: [{
              data: impValues,
              backgroundColor: [pal.primary, pal.teal, pal.sage, pal.danger, pal.gold],
              borderColor: pal.surface,
              borderWidth: 2,
              hoverOffset: 6
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '62%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: { color: pal.text, boxWidth: 12, padding: 12, font: { size: 11, weight: '600' } }
              }
            }
          }
        });
      }
    }

    // 2. Classes de resposta HTTP da JVM (Bar)
    const httpCanvas = document.getElementById('sabiaHttpStatusChart');
    if (httpCanvas) {
      const h = m?.http || { respostas_2xx: 0, respostas_3xx: 0, respostas_4xx: 0, respostas_5xx: 0, respostas_outros: 0 };
      const httpValues = [
        h.respostas_2xx || 0,
        h.respostas_3xx || 0,
        h.respostas_4xx || 0,
        h.respostas_5xx || 0,
        h.respostas_outros || 0
      ];
      if (sabiaHttpStatusChart) {
        sabiaHttpStatusChart.data.datasets[0].data = httpValues;
        sabiaHttpStatusChart.update();
      } else {
        sabiaHttpStatusChart = new Chart(httpCanvas, {
          type: 'bar',
          data: {
            labels: ['2xx (Sucesso)', '3xx (Redir.)', '4xx (Cliente)', '5xx (Servidor)', 'Outros'],
            datasets: [{
              label: 'Respostas HTTP (JVM atual)',
              data: httpValues,
              backgroundColor: [pal.sage, pal.teal, pal.gold, pal.danger, pal.slate],
              borderRadius: 6
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              y: {
                beginAtZero: true,
                ticks: { color: pal.muted, precision: 0 },
                grid: { color: pal.grid }
              },
              x: {
                ticks: { color: pal.text, font: { weight: '600' } },
                grid: { display: false }
              }
            }
          }
        });
      }
    }

    // 3. Latência Fim a Fim (Papagaio) vs Processamento Interno Médio (mesma JVM)
    const latCanvas = document.getElementById('sabiaLatencyChart');
    if (latCanvas) {
      const jvmSeries = Array.isArray(analytics.jvmSeries) ? analytics.jvmSeries : [];
      const healthLat = Array.isArray(analytics.latencyHistory) ? analytics.latencyHistory : [];

      const useJvmTimeline = jvmSeries.length > 0;
      const labels = useJvmTimeline
        ? jvmSeries.map(pt => {
            const d = new Date(pt.coletadoEm);
            const t = Number.isNaN(d.getTime()) ? pt.coletadoEm : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            return pt.jvmRestarted ? `${t} (↻JVM)` : t;
          })
        : healthLat.map(pt => {
            const d = new Date(pt.checkedAt);
            return Number.isNaN(d.getTime()) ? pt.checkedAt : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          });

      const papagaioLatSeries = useJvmTimeline
        ? jvmSeries.map(pt => pt.papagaioLatencyMs)
        : healthLat.map(pt => pt.saudeLatencyMs);

      const jvmInternalSeries = useJvmTimeline
        ? jvmSeries.map(pt => pt.avgProcessingMs)
        : healthLat.map(() => null);

      if (sabiaLatencyChart) {
        sabiaLatencyChart.data.labels = labels;
        sabiaLatencyChart.data.datasets[0].data = papagaioLatSeries;
        sabiaLatencyChart.data.datasets[1].data = jvmInternalSeries;
        sabiaLatencyChart.update();
      } else {
        sabiaLatencyChart = new Chart(latCanvas, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Latência Fim a Fim — Papagaio (ms)',
                data: papagaioLatSeries,
                borderColor: pal.primary,
                backgroundColor: pal.primaryFill,
                borderWidth: 2.5,
                tension: 0.3,
                fill: true,
                pointRadius: 3
              },
              {
                label: 'Proc. Interno Médio — Δ mesma JVM (ms/req)',
                data: jvmInternalSeries,
                borderColor: pal.gold,
                backgroundColor: pal.goldFill,
                borderWidth: 2.5,
                tension: 0.25,
                spanGaps: false,
                fill: false,
                pointRadius: 4
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'bottom',
                labels: { color: pal.text, boxWidth: 12, padding: 12, font: { size: 11, weight: '600' } }
              }
            },
            scales: {
              y: {
                beginAtZero: true,
                ticks: { color: pal.muted, callback: (v) => `${v} ms` },
                grid: { color: pal.grid }
              },
              x: {
                ticks: { color: pal.text, maxTicksLimit: 10 },
                grid: { color: pal.gridSubtle }
              }
            }
          }
        });
      }
    }
  }

  function applySabiaDashboardPayload(payload) {
    if (!payload) return;

    const health = payload.health || {};
    const m = payload.metrics || null;
    const analytics = payload.analytics || {};
    const counts = payload.counts || {};
    const sync = payload.sync || {};

    // Header badges (saúde e versão públicos)
    if (sabiaHealthBadge) {
      sabiaHealthBadge.className = 'ingestion-status-pill';
      if (health.status === 'ok') {
        sabiaHealthBadge.classList.add('status-success');
        sabiaHealthBadge.textContent = 'Saúde: OK';
      } else if (health.status === 'desconhecido') {
        sabiaHealthBadge.classList.add('status-fallback');
        sabiaHealthBadge.textContent = 'Saúde: Aguardando';
      } else {
        sabiaHealthBadge.classList.add('status-error');
        sabiaHealthBadge.textContent = `Saúde: Indisponível${health.httpStatus ? ` (${health.httpStatus})` : ''}`;
      }
    }

    if (sabiaVersionBadge) {
      const ver = health.versao || m?.versao;
      const rev = health.revisao || payload.metricsMeta?.revisao;
      sabiaVersionBadge.textContent = ver
        ? `Sabiá v${ver}${rev ? ` • ${rev}` : ''}`
        : 'Versão indisponível';
    }

    if (sabiaLatencyBadge) {
      const lat = health.latencyMs || analytics.avgPapagaioSaudeLatencyMs;
      sabiaLatencyBadge.textContent = lat ? `Latência: ${lat} ms` : 'Latência: --';
    }

    if (sabiaSyncBadge) {
      sabiaSyncBadge.className = 'ingestion-status-pill';
      if (sync.status === 'success') {
        sabiaSyncBadge.classList.add('status-success');
        sabiaSyncBadge.textContent = sync.deduplicatedLastRun ? 'Métricas OK (Cache)' : 'Métricas Sincronizadas';
      } else if (sync.status === 'manual_ingest') {
        sabiaSyncBadge.classList.add('status-success');
        sabiaSyncBadge.textContent = 'JSON Persistido';
      } else if (!payload.tokenConfigured || sync.status === 'unconfigured') {
        sabiaSyncBadge.classList.add('status-fallback');
        sabiaSyncBadge.textContent = 'Token Pendente (.env)';
      } else if (sync.status === 'auth_error') {
        sabiaSyncBadge.classList.add('status-error');
        sabiaSyncBadge.textContent = 'Token Inválido (401)';
      } else if (sync.status === 'service_unavailable') {
        sabiaSyncBadge.classList.add('status-fallback');
        sabiaSyncBadge.textContent = 'Coleta Desatualizada (503)';
      } else if (sync.stale || sync.status === 'error') {
        sabiaSyncBadge.classList.add('status-error');
        sabiaSyncBadge.textContent = 'Coleta Desatualizada';
      } else {
        sabiaSyncBadge.classList.add('status-fallback');
        sabiaSyncBadge.textContent = payload.hasMetrics ? 'Cache SQLite' : 'Pronto';
      }
    }

    // Banner informativo / erro preservando última coleta válida (Regra 8)
    if (sabiaStatusBanner) {
      if (!payload.tokenConfigured && sync.status !== 'manual_ingest') {
        sabiaStatusBanner.classList.remove('hidden');
        sabiaStatusBanner.innerHTML = `
          <strong>Saúde e versão já monitoradas publicamente em <code>${escapeHtml(payload.sourceUrl)}</code>.</strong>
          Para coletar <code>/api/v1/papagaio/metricas</code>, defina <code>SABIA_PAPAGAIO_TOKEN</code> (64 caracteres hex) no arquivo <code>.env</code> do backend e reinicie o servidor.
          Por segurança, o token do Sabiá nunca é enviado ao navegador nem versionado no Git.
        `;
      } else if (sync.error && (sync.stale || ['auth_error', 'service_unavailable', 'error'].includes(sync.status))) {
        const errTime = sync.lastErrorAt ? ` às ${formatUtcToLocal(sync.lastErrorAt)}` : '';
        sabiaStatusBanner.classList.remove('hidden');
        sabiaStatusBanner.innerHTML = `
          <strong>Coleta de métricas desatualizada${sync.httpStatus ? ` (HTTP ${escapeHtml(sync.httpStatus)})` : ''}${escapeHtml(errTime)}:</strong>
          ${escapeHtml(sync.error)}
          ${payload.hasMetrics ? ' <strong>Última coleta válida preservada sem zerar indicadores.</strong>' : ''}
        `;
      } else {
        sabiaStatusBanner.classList.add('hidden');
        sabiaStatusBanner.textContent = '';
      }
    }

    // Faixa de metadados
    if (sabiaMetaCheckedAt) sabiaMetaCheckedAt.textContent = formatUtcToLocal(health.checkedAt);
    if (sabiaMetaColetadoEm) sabiaMetaColetadoEm.textContent = formatUtcToLocal(m?.coletado_em);
    if (sabiaMetaPrimeiroEvento) {
      sabiaMetaPrimeiroEvento.textContent = m
        ? (m.primeiro_evento_uso_em ? formatUtcToLocal(m.primeiro_evento_uso_em) : 'Nenhum evento registrado ainda')
        : '--';
    }
    if (sabiaMetaSnapshotsCount) sabiaMetaSnapshotsCount.textContent = Number(counts.snapshotsStored || 0).toLocaleString('pt-BR');
    if (sabiaMetaChecksCount) sabiaMetaChecksCount.textContent = Number(counts.healthChecksStored || 0).toLocaleString('pt-BR');

    // Se houver métricas válidas (inclusive preservadas após erro), renderiza tudo
    if (m) {
      const t = m.totais || {};
      if (sabiaTotUsuarios) sabiaTotUsuarios.textContent = Number(t.usuarios_cadastrados || 0).toLocaleString('pt-BR');
      if (sabiaTotHabilitadas) sabiaTotHabilitadas.textContent = Number(t.contas_habilitadas || 0).toLocaleString('pt-BR');
      if (sabiaTotSessao) sabiaTotSessao.textContent = Number(t.usuarios_com_sessao || 0).toLocaleString('pt-BR');
      if (sabiaTotProjetos) sabiaTotProjetos.textContent = Number(t.projetos_habilitados || 0).toLocaleString('pt-BR');
      if (sabiaTotItensAtivos) sabiaTotItensAtivos.textContent = Number(t.itens_ativos || 0).toLocaleString('pt-BR');
      if (sabiaTotItensArquivados) sabiaTotItensArquivados.textContent = Number(t.itens_arquivados || 0).toLocaleString('pt-BR');
      if (sabiaTotVersoes) sabiaTotVersoes.textContent = Number(t.versoes || 0).toLocaleString('pt-BR');
      if (sabiaTotVinculos) sabiaTotVinculos.textContent = Number(t.vinculos || 0).toLocaleString('pt-BR');

      // Janelas móveis 24h vs 30d
      if (sabiaRollingWindowsBody) {
        const w24 = m.ultimas_24h || {};
        const w30 = m.ultimos_30d || {};
        const rows = [
          { label: 'Logins', k: 'logins', note: 'Sessões abertas com sucesso (incl. SSO, desde v1.7.0)' },
          { label: 'Usuários distintos com login', k: 'usuarios_com_login', note: 'Contas distintas com login no intervalo (desde v1.7.0)' },
          { label: 'Versões criadas', k: 'versoes_criadas', note: 'Eventos de criação de versões (inclusive importações)' },
          { label: 'Downloads preparados', k: 'downloads_preparados', note: 'Integridade verificada (não confirma recebimento)' },
          { label: 'Importações concluídas', k: 'importacoes_concluidas', note: 'Conclusões de importação na janela móvel' },
          { label: 'Vínculos criados', k: 'vinculos_criados', note: 'Novos vínculos entre versões e tarefas' }
        ];
        sabiaRollingWindowsBody.innerHTML = rows.map(r => `
          <tr>
            <td style="font-weight: 700; color: var(--ink);">${escapeHtml(r.label)}</td>
            <td style="font-weight: 800; color: var(--eco-brand);">${Number(w24[r.k] || 0).toLocaleString('pt-BR')}</td>
            <td style="font-weight: 800; color: var(--eco-sage);">${Number(w30[r.k] || 0).toLocaleString('pt-BR')}</td>
            <td style="font-size: 0.78rem; color: var(--text-muted);">${escapeHtml(r.note)}</td>
          </tr>
        `).join('');
      }

      // Importações
      if (sabiaImportsTotalBadge) {
        sabiaImportsTotalBadge.textContent = `Total: ${Number(m.importacoes?.total || 0).toLocaleString('pt-BR')}`;
      }

      // HTTP da JVM
      const h = m.http || {};
      if (sabiaJvmUptimeBadge) sabiaJvmUptimeBadge.textContent = `Uptime: ${formatUptimeSeconds(h.uptime_segundos)}`;
      if (sabiaHttpTotalReq) sabiaHttpTotalReq.textContent = Number(h.requisicoes_total || 0).toLocaleString('pt-BR');
      if (sabiaHttpInicio) sabiaHttpInicio.textContent = formatUtcToLocal(h.inicio_processo);
      if (sabiaHttpTempoTotal) sabiaHttpTempoTotal.textContent = `${Number(h.tempo_total_milissegundos || 0).toLocaleString('pt-BR')} ms`;
      if (sabiaHttpAvgDelta) {
        sabiaHttpAvgDelta.textContent = analytics.lastIntervalAvgProcessingMs != null
          ? `${String(analytics.lastIntervalAvgProcessingMs).replace('.', ',')} ms/req (${analytics.lastIntervalDeltaRequests} req)`
          : (analytics.cumulativeJvmAvgMs != null
            ? `${String(analytics.cumulativeJvmAvgMs).replace('.', ',')} ms/req (acum. JVM)`
            : '--');
      }
      if (sabiaHttpRestarts) sabiaHttpRestarts.textContent = String(analytics.jvmRestartCount || 0);

      // Armazenamento lógico & objetos
      const arm = m.armazenamento || {};
      const obj = arm.objetos || {};
      if (sabiaStorageModoBadge) sabiaStorageModoBadge.textContent = `Modo: ${String(arm.modo || '--').toUpperCase()}`;

      const limite = Number(arm.limite || 0);
      const usado = Number(arm.usado || 0);
      const pct = limite > 0 ? Math.min(100, Math.round((usado / limite) * 1000) / 10) : 0;
      if (sabiaStorageQuotaText) {
        sabiaStorageQuotaText.textContent = limite > 0
          ? `${formatLogicalBytes(usado)} / ${formatLogicalBytes(limite)} (${String(pct).replace('.', ',')}%)`
          : `${formatLogicalBytes(usado)} (sem limite configurado)`;
      }
      if (sabiaStorageBarFill) sabiaStorageBarFill.style.width = `${limite > 0 ? Math.min(100, pct) : 0}%`;
      if (sabiaStorageUsado) sabiaStorageUsado.textContent = formatLogicalBytes(usado);
      if (sabiaStorageReservado) sabiaStorageReservado.textContent = formatLogicalBytes(arm.reservado || 0);
      if (sabiaStorageLegado) sabiaStorageLegado.textContent = formatLogicalBytes(arm.legado || 0);
      if (sabiaObjDedup) sabiaObjDedup.textContent = formatLogicalBytes(obj.bytes_duplicados_evitados || 0);
      if (sabiaObjUnicos) sabiaObjUnicos.textContent = Number(obj.unicos || 0).toLocaleString('pt-BR');
      if (sabiaObjGzip) sabiaObjGzip.textContent = Number(obj.gzip || 0).toLocaleString('pt-BR');
      if (sabiaObjZstd) sabiaObjZstd.textContent = Number(obj.zstd || 0).toLocaleString('pt-BR');

      // Operações R2 (condicional quando modo === 's3')
      const r2 = arm.operacoes_r2 || null;
      const showR2 = arm.modo === 's3' && Boolean(r2);
      if (sabiaR2Content) sabiaR2Content.classList.toggle('hidden', !showR2);
      if (sabiaR2EmptyNote) sabiaR2EmptyNote.classList.toggle('hidden', showR2);
      if (sabiaR2MesBadge) sabiaR2MesBadge.textContent = showR2 ? `Competência UTC: ${r2.mes}` : `Modo atual: ${String(arm.modo || '--').toUpperCase()}`;

      if (showR2) {
        const pctA = r2.limite_a > 0 ? Math.min(100, Math.round((r2.a / r2.limite_a) * 1000) / 10) : 0;
        const pctB = r2.limite_b > 0 ? Math.min(100, Math.round((r2.b / r2.limite_b) * 1000) / 10) : 0;
        if (sabiaR2ClassAText) {
          sabiaR2ClassAText.textContent = `${Number(r2.a).toLocaleString('pt-BR')} / ${Number(r2.limite_a).toLocaleString('pt-BR')} (${String(pctA).replace('.', ',')}%)`;
        }
        if (sabiaR2ClassABar) sabiaR2ClassABar.style.width = `${pctA}%`;
        if (sabiaR2ClassBText) {
          sabiaR2ClassBText.textContent = `${Number(r2.b).toLocaleString('pt-BR')} / ${Number(r2.limite_b).toLocaleString('pt-BR')} (${String(pctB).replace('.', ',')}%)`;
        }
        if (sabiaR2ClassBBar) sabiaR2ClassBBar.style.width = `${pctB}%`;
      }
    }

    renderSabiaCharts(payload);
  }

  async function loadSabiaDashboard() {
    if (!window.PapagaioAPI) return;
    try {
      const payload = await window.PapagaioAPI.getSabiaDashboard();
      applySabiaDashboardPayload(payload);
    } catch (err) {
      console.warn('[PAPAGaio] Erro ao carregar painel do Sabiá:', err.message);
    }
  }

  if (btnSyncSabia) {
    btnSyncSabia.addEventListener('click', async () => {
      if (!window.PapagaioAPI) return;
      const original = btnSyncSabia.textContent;
      btnSyncSabia.disabled = true;
      btnSyncSabia.textContent = '⏳ Coletando Sabiá...';
      try {
        const payload = await window.PapagaioAPI.syncSabia(false);
        applySabiaDashboardPayload(payload);
        loadIngestionLogs();

        if (payload.ok) {
          showToast({
            title: 'Sabiá Sincronizado!',
            message: payload.deduplicated
              ? `Saúde OK (${payload.health?.latencyMs || 0}ms) • Coleta em cache já registrada (deduplicada).`
              : `Saúde OK (${payload.health?.latencyMs || 0}ms) • Novo snapshot salvo (${payload.counts?.snapshotsStored || 0} no histórico).`,
            type: 'success',
            duration: 4000
          });
        } else {
          showToast({
            title: payload.healthOk ? 'Saúde OK • Métricas com Aviso' : 'Sabiá com Aviso',
            message: payload.error || payload.sync?.error || 'Verifique SABIA_PAPAGAIO_TOKEN no .env do servidor.',
            type: 'warning',
            duration: 5000
          });
        }
      } catch (err) {
        showToast({
          title: 'Erro ao sincronizar Sabiá',
          message: err.message || 'Falha de comunicação com o backend.',
          type: 'error'
        });
      } finally {
        btnSyncSabia.disabled = false;
        btnSyncSabia.textContent = original;
      }
    });
  }

  // Re-estiliza todos os gráficos Chart.js ao alternar Modo Claro / Escuro
  window.addEventListener('papagaio:themechange', () => {
    Chart.defaults.color = getEcoPalette().muted;
    const destroyChart = (ref) => { if (ref) ref.destroy(); return null; };
    kanbanDonutChart = destroyChart(kanbanDonutChart);
    disciplineBarChart = destroyChart(disciplineBarChart);
    healthGaugeChart = destroyChart(healthGaugeChart);
    timelineLineChart = destroyChart(timelineLineChart);
    telemetryChart = destroyChart(telemetryChart);
    emaStatusDonutChart = destroyChart(emaStatusDonutChart);
    emaEvolutionLineChart = destroyChart(emaEvolutionLineChart);
    emaMonthlyBarChart = destroyChart(emaMonthlyBarChart);
    emaGradesBarChart = destroyChart(emaGradesBarChart);
    sabiaImportsChart = destroyChart(sabiaImportsChart);
    sabiaHttpStatusChart = destroyChart(sabiaHttpStatusChart);
    sabiaLatencyChart = destroyChart(sabiaLatencyChart);

    if (lastKanbanSummary) renderKanbanCharts(lastKanbanSummary);
    if (lastTelemetryPayload) renderTelemetryChart(lastTelemetryPayload);
    if (lastEmaPayload) renderEmaCharts(lastEmaPayload);
    if (lastSabiaPayload) renderSabiaCharts(lastSabiaPayload);
  });

  // ==========================================================================
  // INICIALIZAÇÃO E POLLING EM TEMPO REAL
  // ==========================================================================
  const savedView = localStorage.getItem('papagaio_active_view') || 'telemetry';
  switchDashboardView(savedView);

  hydrateUserProfileFromBackend();
  loadTelemetryData();
  loadGaioUsers();
  loadKanbanData();
  loadEmaDashboard();
  loadSabiaDashboard();
  loadIngestionLogs();

  // Polling ao vivo no backend (/api/telemetry/realtime) a cada 5 segundos
  setInterval(async () => {
    if (viewTelemetry && viewTelemetry.classList.contains('active') && window.PapagaioAPI) {
      try {
        const snap = await window.PapagaioAPI.getTelemetryRealtime(currentAppId);
        // Micro-oscilação visual de leitura instantânea em torno do último dado real do banco
        const cpuVisual = Math.max(2, Math.min(98, Number(snap.cpuPct) + (Math.random() * 2 - 1)));
        const ramVisual = Math.max(0.2, Math.min(snap.ramCapacityGB, Number(snap.ramGB) + (Math.random() * 0.14 - 0.07)));
        updateHardwareGauges({
          cpuPct: Math.round(cpuVisual * 10) / 10,
          ramGB: Math.round(ramVisual * 10) / 10,
          ramCapacityGB: snap.ramCapacityGB,
          temperatureC: snap.temperatureC,
          requestsPerSec: snap.requestsPerSec,
          usersOnline: snap.usersOnline,
          uptimePct: snap.uptimePct
        });
      } catch (_err) {
        // Silencioso durante polling
      }
    }
  }, 5000);
})();
