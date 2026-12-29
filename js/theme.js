/**
 * PAPAGAIO - Controlador de Tema do Ecossistema GAIO (Claro / Escuro)
 * Alinhado à identidade visual oficial (#57831E, #37541F, #FDD177) e ao padrão do Sabiá.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'papagaio_tema';

  function getSavedTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'escuro' || saved === 'claro') return saved;
    } catch (_err) {
      // ignora indisponibilidade de storage
    }
    return 'claro';
  }

  function applyTheme(mode, persist = true) {
    const normalized = mode === 'escuro' ? 'escuro' : 'claro';
    const root = document.documentElement;
    if (normalized === 'escuro') {
      root.setAttribute('data-tema', 'escuro');
    } else {
      root.removeAttribute('data-tema');
    }

    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, normalized);
      } catch (_err) {
        // ignora
      }
    }

    updateToggleButtons(normalized);
    global.dispatchEvent(new CustomEvent('papagaio:themechange', { detail: { theme: normalized } }));
    return normalized;
  }

  function updateToggleButtons(theme) {
    const isDark = theme === 'escuro';
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('aria-label', isDark ? 'Ativar modo claro' : 'Ativar modo escuro');
      btn.setAttribute('title', isDark ? 'Ativar modo claro' : 'Ativar modo escuro');
    });
  }

  function isDark() {
    return document.documentElement.getAttribute('data-tema') === 'escuro';
  }

  function getPalette() {
    const dark = isDark();
    return {
      isDark: dark,
      // Cores da marca PAPAGAIO + Ecossistema GAIO
      primary: dark ? '#8BC34A' : '#57831E',
      primaryFill: dark ? 'rgba(139, 195, 74, 0.22)' : 'rgba(87, 131, 30, 0.16)',
      forest: dark ? '#5FA876' : '#37541F',
      sage: dark ? '#6BC497' : '#2B845E',
      sageFill: dark ? 'rgba(107, 196, 151, 0.20)' : 'rgba(43, 132, 94, 0.15)',
      gold: dark ? '#FDD177' : '#C98A1A',
      goldSoft: '#FDD177',
      goldFill: dark ? 'rgba(253, 209, 119, 0.22)' : 'rgba(201, 138, 26, 0.16)',
      olive: dark ? '#A8D8B4' : '#6B8E23',
      teal: dark ? '#56B8A9' : '#1F6F66',
      slate: dark ? '#8EA397' : '#52655D',
      danger: dark ? '#F08A78' : '#C44536',
      warning: dark ? '#F5B841' : '#C97B10',
      // Superfícies e textos dos gráficos Chart.js
      text: dark ? '#E8F1E9' : '#172620',
      muted: dark ? '#BDCEC3' : '#506059',
      grid: dark ? 'rgba(232, 241, 233, 0.09)' : 'rgba(23, 38, 32, 0.08)',
      gridSubtle: dark ? 'rgba(232, 241, 233, 0.05)' : 'rgba(23, 38, 32, 0.05)',
      surface: dark ? '#1D3028' : '#FFFEF9',
      tooltipBg: dark ? '#10221B' : '#172620',
      tooltipBorder: dark ? '#8BC34A' : '#57831E',
      tooltipTitle: '#FFF9ED',
      tooltipBody: '#E8F1E9',
      gaugeTrack: dark ? 'rgba(232, 241, 233, 0.12)' : 'rgba(23, 38, 32, 0.10)'
    };
  }

  // Aplica imediatamente antes da primeira pintura
  applyTheme(getSavedTheme(), false);

  document.addEventListener('DOMContentLoaded', () => {
    updateToggleButtons(isDark() ? 'escuro' : 'claro');
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTheme(isDark() ? 'claro' : 'escuro', true);
      });
    });
  });

  global.PapagaioTheme = {
    isDark,
    getTheme: () => (isDark() ? 'escuro' : 'claro'),
    setTheme: (mode) => applyTheme(mode, true),
    toggleTheme: () => applyTheme(isDark() ? 'claro' : 'escuro', true),
    getPalette
  };
})(window);
