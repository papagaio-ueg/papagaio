/**
 * PAPAGaio 🦜 - Módulo de Autenticação, Transições e Validações
 * Arquivo: js/auth.js
 *
 * Responsabilidades:
 * 1. Alternância fluida em 1 clique entre Login e Registro sem reload de página
 * 2. Validação rigorosa no cliente (letras no nome, formato de e-mail, senhas)
 * 3. Integração real com o Backend REST (/api/auth/*) com persistência em SQLite
 * 4. Fallback transparente para armazenamento local caso o backend esteja offline
 */

(function () {
  'use strict';

  // --- Elementos do DOM: Formulários e Cards ---
  const loginCard = document.getElementById('loginCard');
  const registerCard = document.getElementById('registerCard');
  const verificationCard = document.getElementById('verificationCard');

  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const verificationForm = document.getElementById('verificationForm');

  // Botões de alternância em 1 clique
  const btnGoToRegister = document.getElementById('btnGoToRegister');
  const btnGoToLogin = document.getElementById('btnGoToLogin');
  const btnBackToRegister = document.getElementById('btnBackToRegister');
  const btnResendCode = document.getElementById('btnResendCode');

  // Inputs do Login
  const loginEmail = document.getElementById('loginEmail');
  const loginPassword = document.getElementById('loginPassword');
  const loginEmailError = document.getElementById('loginEmailError');
  const loginPasswordError = document.getElementById('loginPasswordError');

  // Inputs do Registro
  const registerName = document.getElementById('registerName');
  const registerEmail = document.getElementById('registerEmail');
  const registerPassword = document.getElementById('registerPassword');
  const registerConfirmPassword = document.getElementById('registerConfirmPassword');

  const registerNameError = document.getElementById('registerNameError');
  const registerEmailError = document.getElementById('registerEmailError');
  const registerPasswordError = document.getElementById('registerPasswordError');
  const registerConfirmPasswordError = document.getElementById('registerConfirmPasswordError');

  // Inputs da Verificação de E-mail
  const verificationCode = document.getElementById('verificationCode');
  const verificationCodeError = document.getElementById('verificationCodeError');
  const verificationEmailTarget = document.getElementById('verificationEmailTarget');

  // Container de Toasts
  const toastContainer = document.getElementById('toastContainer');

  // Estado Temporário em Memória para o Registro Atual
  let pendingRegistration = {
    name: '',
    email: '',
    password: '',
    code: '',
    mode: 'backend'
  };

  // ==========================================================================
  // SISTEMA DE NOTIFICAÇÕES (TOAST)
  // ==========================================================================
  function showToast({ title, message, code = null, type = 'info', duration = 8000 }) {
    if (!toastContainer) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'warning') icon = '⚠️';
    if (type === 'error') icon = '❌';

    let codeHtml = '';
    if (code) {
      codeHtml = `
        <div style="margin-top: 6px;">
          <span style="font-size: 0.8rem; color: #94A3B8; display: block;">Código de Verificação:</span>
          <span class="toast-code-badge">${code}</span>
        </div>
      `;
    }

    toast.innerHTML = `
      <span class="toast-icon">${icon}</span>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        <div class="toast-message">${message}</div>
        ${codeHtml}
      </div>
      <button type="button" class="toast-close" aria-label="Fechar notificação">&times;</button>
    `;

    toastContainer.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    const closeBtn = toast.querySelector('.toast-close');
    const dismiss = () => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    };

    closeBtn.addEventListener('click', dismiss);

    if (duration > 0) {
      setTimeout(dismiss, duration);
    }
  }

  // ==========================================================================
  // TRANSIÇÃO DE FORMULÁRIOS EM 1 CLIQUE
  // ==========================================================================
  function switchView(targetCard) {
    [loginCard, registerCard, verificationCard].forEach(card => {
      if (card) {
        card.classList.remove('active');
        card.classList.add('hidden');
      }
    });

    clearAllErrors();

    if (targetCard) {
      targetCard.classList.remove('hidden');
      targetCard.classList.add('active');

      const firstInput = targetCard.querySelector('input:not([type="hidden"])');
      if (firstInput) {
        setTimeout(() => firstInput.focus(), 150);
      }
    }
  }

  if (btnGoToRegister) {
    btnGoToRegister.addEventListener('click', () => switchView(registerCard));
  }
  if (btnGoToLogin) {
    btnGoToLogin.addEventListener('click', () => switchView(loginCard));
  }
  if (btnBackToRegister) {
    btnBackToRegister.addEventListener('click', () => switchView(registerCard));
  }

  // ==========================================================================
  // TOGGLE DE VISIBILIDADE DE SENHA
  // ==========================================================================
  document.querySelectorAll('.input-toggle-password').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      if (!input) return;

      if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = '🔒';
        btn.setAttribute('aria-label', 'Ocultar senha');
      } else {
        input.type = 'password';
        btn.textContent = '👁️';
        btn.setAttribute('aria-label', 'Mostrar senha');
      }
    });
  });

  // ==========================================================================
  // VALIDADORES AUXILIARES
  // ==========================================================================
  function isValidEmail(email) {
    const re = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
    return re.test(String(email).trim());
  }

  function isValidName(name) {
    const trimmed = String(name).trim();
    if (trimmed.length < 2) return false;
    const re = /^[A-Za-zÀ-ÖØ-öø-ÿ\s]+$/;
    return re.test(trimmed);
  }

  function setFieldError(input, errorElement, message) {
    if (input) {
      input.classList.add('is-invalid');
      input.classList.remove('is-valid');
    }
    if (errorElement) {
      errorElement.textContent = message;
      errorElement.classList.add('visible');
    }
  }

  function clearFieldError(input, errorElement) {
    if (input) {
      input.classList.remove('is-invalid');
    }
    if (errorElement) {
      errorElement.textContent = '';
      errorElement.classList.remove('visible');
    }
  }

  function clearAllErrors() {
    document.querySelectorAll('.form-input').forEach(input => {
      input.classList.remove('is-invalid');
    });
    document.querySelectorAll('.form-error-msg').forEach(msg => {
      msg.textContent = '';
      msg.classList.remove('visible');
    });
  }

  function isNetworkError(err) {
    return err && (err.status === undefined || err.name === 'TypeError');
  }

  // ==========================================================================
  // MÁSCARAS E REGRAS DE ENTRADA EM TEMPO REAL
  // ==========================================================================
  if (registerName) {
    registerName.addEventListener('input', () => {
      const rawVal = registerName.value;
      if (rawVal.length > 0 && !isValidName(rawVal)) {
        setFieldError(
          registerName,
          registerNameError,
          'O nome aceita apenas letras maiúsculas e minúsculas (sem números ou símbolos).'
        );
      } else {
        clearFieldError(registerName, registerNameError);
      }
    });
  }

  if (verificationCode) {
    verificationCode.addEventListener('input', (e) => {
      const numericOnly = e.target.value.replace(/\D/g, '');
      e.target.value = numericOnly;
      if (numericOnly.length > 0) {
        clearFieldError(verificationCode, verificationCodeError);
      }
    });

    verificationCode.addEventListener('keypress', (e) => {
      if (!/[0-9]/.test(e.key)) {
        e.preventDefault();
      }
    });
  }

  // ==========================================================================
  // SUBMISSÃO: FORMULÁRIO DE LOGIN (BACKEND REST + FALLBACK LOCAL)
  // ==========================================================================
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAllErrors();

      let hasError = false;
      const emailVal = loginEmail.value.trim();
      const passwordVal = loginPassword.value;

      if (!emailVal) {
        setFieldError(loginEmail, loginEmailError, 'Informe seu e-mail cadastrado.');
        hasError = true;
      } else if (!isValidEmail(emailVal)) {
        setFieldError(loginEmail, loginEmailError, 'Formato inválido. O usuário deve ser um e-mail válido.');
        hasError = true;
      }

      if (!passwordVal) {
        setFieldError(loginPassword, loginPasswordError, 'Informe sua senha.');
        hasError = true;
      }

      if (hasError) return;

      const submitBtn = document.getElementById('btnLoginSubmit');
      if (submitBtn) submitBtn.disabled = true;

      try {
        if (window.PapagaioAPI) {
          const result = await window.PapagaioAPI.login({
            email: emailVal,
            password: passwordVal
          });

          window.PapagaioAPI.setToken(result.token);
          const sessionUser = {
            id: result.user.id,
            name: result.user.name,
            email: result.user.email,
            avatar: result.user.avatar || null,
            avatarType: result.user.avatarType || 'initials',
            loginTime: new Date().toISOString()
          };
          sessionStorage.setItem('papagaio_current_user', JSON.stringify(sessionUser));
          localStorage.setItem('papagaio_current_user', JSON.stringify(sessionUser));

          showToast({
            title: 'Login autenticado via Backend!',
            message: `Bem-vindo de volta, ${result.user.name}! Redirecionando para o Dashboard...`,
            type: 'success',
            duration: 1500
          });

          setTimeout(() => {
            window.location.href = 'dashboard.html';
          }, 900);
          return;
        }
      } catch (err) {
        if (!isNetworkError(err)) {
          setFieldError(loginPassword, loginPasswordError, err.message || 'Credenciais inválidas.');
          if (submitBtn) submitBtn.disabled = false;
          return;
        }
        // Se o backend estiver offline, faz fallback local sem travar o usuário
        console.warn('[PAPAGaio] Backend indisponível no login, usando fallback local:', err.message);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }

      // Fallback local caso o servidor Node.js não esteja em execução
      const usersDb = JSON.parse(localStorage.getItem('papagaio_users') || '[]');
      const matchedUser = usersDb.find(u => u.email.toLowerCase() === emailVal.toLowerCase());
      let loggedUser = null;
      if (matchedUser) {
        if (matchedUser.password !== passwordVal) {
          setFieldError(loginPassword, loginPasswordError, 'Senha incorreta.');
          return;
        }
        loggedUser = matchedUser;
      } else {
        loggedUser = {
          name: emailVal.split('@')[0].replace(/[._-]/g, ' '),
          email: emailVal
        };
      }

      sessionStorage.setItem('papagaio_current_user', JSON.stringify({
        name: loggedUser.name,
        email: loggedUser.email,
        avatar: loggedUser.avatar || null,
        avatarType: loggedUser.avatarType || 'initials',
        loginTime: new Date().toISOString()
      }));

      showToast({
        title: 'Login offline (modo local)',
        message: `Backend desconectado. Entrando como ${loggedUser.name}...`,
        type: 'warning',
        duration: 1800
      });

      setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 1000);
    });
  }

  // ==========================================================================
  // SUBMISSÃO: FORMULÁRIO DE REGISTRO
  // ==========================================================================
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAllErrors();

      let hasError = false;
      const nameVal = registerName.value.trim();
      const emailVal = registerEmail.value.trim();
      const passVal = registerPassword.value;
      const confirmPassVal = registerConfirmPassword.value;

      if (!nameVal) {
        setFieldError(registerName, registerNameError, 'O nome é obrigatório.');
        hasError = true;
      } else if (!isValidName(nameVal)) {
        setFieldError(
          registerName,
          registerNameError,
          'O nome deve conter apenas letras maiúsculas e minúsculas (sem números).'
        );
        hasError = true;
      }

      if (!emailVal) {
        setFieldError(registerEmail, registerEmailError, 'O e-mail é obrigatório.');
        hasError = true;
      } else if (!isValidEmail(emailVal)) {
        setFieldError(registerEmail, registerEmailError, 'Digite um e-mail válido.');
        hasError = true;
      }

      if (!passVal) {
        setFieldError(registerPassword, registerPasswordError, 'A senha é obrigatória.');
        hasError = true;
      } else if (passVal.length < 6) {
        setFieldError(registerPassword, registerPasswordError, 'A senha deve ter no mínimo 6 caracteres.');
        hasError = true;
      }

      if (!confirmPassVal) {
        setFieldError(registerConfirmPassword, registerConfirmPasswordError, 'Confirme sua senha.');
        hasError = true;
      } else if (passVal !== confirmPassVal) {
        setFieldError(registerConfirmPassword, registerConfirmPasswordError, 'As senhas não coincidem.');
        hasError = true;
      }

      if (hasError) return;

      let generatedCode = '';
      let mode = 'backend';

      try {
        const res = await window.PapagaioAPI.registerStart({
          name: nameVal,
          email: emailVal,
          password: passVal
        });
        generatedCode = res.verificationCode;
      } catch (err) {
        if (!isNetworkError(err)) {
          setFieldError(registerEmail, registerEmailError, err.message);
          return;
        }
        mode = 'local';
        generatedCode = String(Math.floor(100000 + Math.random() * 900000));
      }

      pendingRegistration = {
        name: nameVal,
        email: emailVal,
        password: passVal,
        code: generatedCode,
        mode
      };

      if (verificationEmailTarget) {
        verificationEmailTarget.textContent = emailVal;
      }
      if (verificationCode) {
        verificationCode.value = '';
      }

      showToast({
        title: 'Código de verificação gerado!',
        message: mode === 'backend'
          ? `Código gerado pelo Backend para ${emailVal}. Insira abaixo para validar:`
          : `Simulação offline para ${emailVal}. Insira o código abaixo para validar:`,
        code: generatedCode,
        type: 'info',
        duration: 15000
      });

      switchView(verificationCard);
    });
  }

  // ==========================================================================
  // REENVIAR CÓDIGO POR E-MAIL
  // ==========================================================================
  if (btnResendCode) {
    btnResendCode.addEventListener('click', async () => {
      if (!pendingRegistration.email) {
        switchView(registerCard);
        return;
      }

      let newCode = '';
      try {
        if (pendingRegistration.mode === 'backend' && window.PapagaioAPI) {
          const res = await window.PapagaioAPI.registerResend(pendingRegistration.email);
          newCode = res.verificationCode;
        } else {
          newCode = String(Math.floor(100000 + Math.random() * 900000));
        }
      } catch (err) {
        showToast({
          title: 'Não foi possível reenviar',
          message: err.message || 'Tente novamente.',
          type: 'error'
        });
        return;
      }

      pendingRegistration.code = newCode;
      showToast({
        title: 'Novo código gerado!',
        message: `Reenviamos o código para ${pendingRegistration.email}.`,
        code: newCode,
        type: 'info',
        duration: 15000
      });
    });
  }

  // ==========================================================================
  // SUBMISSÃO: CONFIRMAÇÃO DO CÓDIGO DE E-MAIL
  // ==========================================================================
  if (verificationForm) {
    verificationForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAllErrors();

      const enteredCode = verificationCode.value.trim();

      if (!enteredCode) {
        setFieldError(verificationCode, verificationCodeError, 'Digite o código numérico de 6 dígitos.');
        return;
      }

      if (pendingRegistration.mode === 'backend' && window.PapagaioAPI) {
        try {
          await window.PapagaioAPI.registerConfirm({
            email: pendingRegistration.email,
            code: enteredCode
          });
        } catch (err) {
          setFieldError(
            verificationCode,
            verificationCodeError,
            err.message || 'Código incorreto! Verifique o número exibido na notificação.'
          );
          return;
        }
      } else {
        if (enteredCode !== pendingRegistration.code) {
          setFieldError(
            verificationCode,
            verificationCodeError,
            'Código incorreto! Verifique o número exibido na notificação e tente novamente.'
          );
          return;
        }
        const usersDb = JSON.parse(localStorage.getItem('papagaio_users') || '[]');
        const filteredDb = usersDb.filter(u => u.email.toLowerCase() !== pendingRegistration.email.toLowerCase());
        filteredDb.push({
          name: pendingRegistration.name,
          email: pendingRegistration.email,
          password: pendingRegistration.password,
          registeredAt: new Date().toISOString()
        });
        localStorage.setItem('papagaio_users', JSON.stringify(filteredDb));
      }

      registerForm.reset();

      if (loginEmail) {
        loginEmail.value = pendingRegistration.email;
      }

      showToast({
        title: 'Cadastro Concluído com Sucesso!',
        message: 'Sua conta foi validada e salva no banco de dados. Faça login agora.',
        type: 'success',
        duration: 6000
      });

      switchView(loginCard);
    });
  }

  // ==========================================================================
  // INICIALIZAÇÃO
  // ==========================================================================
  switchView(loginCard);
})();
