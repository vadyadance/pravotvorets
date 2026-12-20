/* ==========================================================================
   Правотворец — юридический консалтинг
   Интерфейсная логика: меню, анимации, FAQ, форма, модальное окно.
   ========================================================================== */
(() => {
  'use strict';

  document.documentElement.classList.add('js');

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Веб-шрифты подключаются без блокировки первой отрисовки.
     Если Google Fonts недоступен, сайт остаётся на системной паре шрифтов. */
  const loadWebFonts = () => {
    if (document.querySelector('link[data-web-fonts]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500..700;1,500..700&family=Golos+Text:wght@400..600&display=swap';
    link.dataset.webFonts = 'true';
    document.head.appendChild(link);
  };
  loadWebFonts();

  /* Плавная прокрутка к форме.
     Своя rAF-анимация вместо scrollIntoView({ behavior: 'smooth' }):
     она одинаково надёжно работает после закрытия мобильного меню
     и не зависит от поддержки scrollend в браузере. */
  const scrollToY = (targetY, duration = 760) =>
    new Promise((resolve) => {
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const target = Math.min(Math.max(0, targetY), maxY);

      if (reduceMotion) {
        window.scrollTo(0, target);
        resolve();
        return;
      }

      const startY = window.scrollY;
      const distance = target - startY;
      if (Math.abs(distance) < 4) {
        window.scrollTo(0, target);
        resolve();
        return;
      }

      const root = document.documentElement;
      const previousBehavior = root.style.scrollBehavior;
      const startTime = performance.now();
      const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

      // Отключаем CSS scroll-behavior: smooth только на время ручной анимации.
      root.style.scrollBehavior = 'auto';

      const step = (now) => {
        const progress = Math.min((now - startTime) / duration, 1);
        window.scrollTo(0, startY + distance * easeInOutCubic(progress));
        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          root.style.scrollBehavior = previousBehavior;
          resolve();
        }
      };

      requestAnimationFrame(step);
    });

  /* Текущий год в подвале ------------------------------------------------ */
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* Шапка: фон при прокрутке --------------------------------------------- */
  const header = $('#header');
  if (header) {
    const updateHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
    updateHeader();
    window.addEventListener('scroll', updateHeader, { passive: true });
  }

  /* Появление блоков при прокрутке --------------------------------------- */
  const revealEls = $$('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -6% 0px' }
    );
    revealEls.forEach((el) => revealObserver.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  /* Анимированные показатели --------------------------------------------- */
  const counters = $$('[data-count]');
  if (counters.length && 'IntersectionObserver' in window && !reduceMotion) {
    const animateCounter = (el) => {
      const target = Number(el.dataset.count);
      if (!Number.isFinite(target)) return;
      const duration = 1100;
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = String(Math.round(target * eased));
        if (progress < 1) requestAnimationFrame(tick);
        else el.textContent = String(target);
      };
      requestAnimationFrame(tick);
    };

    counters.forEach((el) => {
      el.textContent = '0';
    });

    const counterObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animateCounter(entry.target);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.4 }
    );
    counters.forEach((el) => counterObserver.observe(el));
  }

  /* Плавное движение рук у логотипа на первом экране --------------------- */
  const heroLogo = $('.hero__logo');
  const heroLogoImg = $('#hero-logo-img');
  const heroLogoCanvas = $('#hero-logo-canvas');
  const heroLogoCtx = heroLogoCanvas ? heroLogoCanvas.getContext('2d') : null;

  if (heroLogo && heroLogoImg && heroLogoCanvas && heroLogoCtx && !reduceMotion) {
    const SIZE = 512;
    const STRIP = 2;
    const AMPLITUDE = 10;
    const CYCLE_MS = 4200;
    const RAMP = 70;

    // Вес плавно растёт от плеча к кисти, чтобы руки двигались без разрыва у подмышек.
    const armWeight = (x) => {
      let t = 0;
      if (x < 200) t = (200 - x) / RAMP;
      else if (x > 312) t = (x - 312) / RAMP;
      t = Math.min(1, Math.max(0, t));
      return t * t * (3 - 2 * t);
    };

    const drawHeroLogo = (time) => {
      const phase = (time % CYCLE_MS) / CYCLE_MS;
      const lift = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);

      heroLogoCtx.clearRect(0, 0, SIZE, SIZE);
      for (let x = 0; x < SIZE; x += STRIP) {
        const weight = armWeight(x + STRIP / 2);
        const offsetY = weight > 0.001 ? -AMPLITUDE * lift * weight : 0;
        heroLogoCtx.drawImage(heroLogoImg, x, 0, STRIP, SIZE, x, offsetY, STRIP, SIZE);
      }
    };

    let started = false;
    let inView = true;
    let rafId = 0;

    const tick = (now) => {
      drawHeroLogo(now);
      rafId = inView && !document.hidden ? requestAnimationFrame(tick) : 0;
    };

    const ensureRunning = () => {
      if (started && inView && !document.hidden && !rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const startHeroLogo = () => {
      if (started || !heroLogoImg.naturalWidth) return;
      heroLogoCtx.imageSmoothingEnabled = true;
      drawHeroLogo(performance.now());
      heroLogoCanvas.hidden = false;
      heroLogoImg.hidden = true;
      started = true;
      ensureRunning();
    };

    if (heroLogoImg.complete && heroLogoImg.naturalWidth > 0) {
      startHeroLogo();
    } else {
      heroLogoImg.addEventListener('load', startHeroLogo, { once: true });
    }

    document.addEventListener('visibilitychange', ensureRunning);

    if ('IntersectionObserver' in window) {
      const logoObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            inView = entry.isIntersecting;
            if (inView) {
              ensureRunning();
            } else if (rafId) {
              cancelAnimationFrame(rafId);
              rafId = 0;
            }
          });
        },
        { threshold: 0 }
      );
      logoObserver.observe(heroLogo);
    }
  }

  /* Подсветка активного пункта меню -------------------------------------- */
  const navLinks = $$('.header__link');
  const navSections = navLinks
    .map((link) => {
      const id = link.getAttribute('href');
      return id && id.startsWith('#') ? document.getElementById(id.slice(1)) : null;
    })
    .filter(Boolean);

  if (navSections.length && 'IntersectionObserver' in window) {
    const setActiveSection = (id) => {
      navLinks.forEach((link) => link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`));
    };
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        });
      },
      { rootMargin: '-42% 0px -52% 0px', threshold: 0 }
    );
    navSections.forEach((section) => sectionObserver.observe(section));
  }

  /* Мобильное меню -------------------------------------------------------- */
  const mobileNav = $('#mobile-nav');
  const navToggle = $('.header__toggle');
  if (mobileNav && navToggle) {
    const panel = $('.mobile-nav__panel', mobileNav);
    const closeButton = $('.mobile-nav__close', mobileNav);
    let lastFocused = null;

    const focusableInPanel = () =>
      $$('a[href], button:not([disabled])', panel).filter((el) => el.offsetParent !== null);

    const openNav = () => {
      lastFocused = document.activeElement;
      mobileNav.classList.add('is-open');
      mobileNav.setAttribute('aria-hidden', 'false');
      navToggle.setAttribute('aria-expanded', 'true');
      document.body.classList.add('nav-open');
      if (closeButton) closeButton.focus({ preventScroll: true });
    };

    const closeNav = (returnFocus = true) => {
      if (!mobileNav.classList.contains('is-open')) return;
      mobileNav.classList.remove('is-open');
      mobileNav.setAttribute('aria-hidden', 'true');
      navToggle.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('nav-open');
      if (returnFocus) {
        const focusTarget =
          lastFocused && lastFocused !== document.body && lastFocused.isConnected ? lastFocused : navToggle;
        focusTarget.focus({ preventScroll: true });
      }
    };

    navToggle.addEventListener('click', openNav);
    $$('[data-nav-close]', mobileNav).forEach((el) => el.addEventListener('click', () => closeNav()));
    $$('[data-nav-link]', mobileNav).forEach((el) => el.addEventListener('click', () => closeNav(false)));

    document.addEventListener('keydown', (event) => {
      if (!mobileNav.classList.contains('is-open')) return;

      if (event.key === 'Escape') {
        closeNav();
        return;
      }

      if (event.key === 'Tab') {
        const items = focusableInPanel();
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 960) closeNav(false);
    });

    // Если пользователь открыл меню и повернул экран/изменил масштаб — не оставляем aria-hidden на видимом элементе.
    window.addEventListener('pageshow', () => closeNav(false));
  }

  /* FAQ-аккордеон --------------------------------------------------------- */
  const faqItems = $$('.faq-item');
  if (faqItems.length) {
    const setItemState = (item, open) => {
      const trigger = $('.faq-item__trigger', item);
      const panel = $('.faq-item__panel', item);
      if (!trigger || !panel) return;
      item.classList.toggle('is-open', open);
      trigger.setAttribute('aria-expanded', String(open));
      panel.setAttribute('aria-hidden', String(!open));
      panel.inert = !open;
    };

    faqItems.forEach((item) => {
      const trigger = $('.faq-item__trigger', item);
      setItemState(item, item.classList.contains('is-open'));
      if (!trigger) return;

      trigger.addEventListener('click', () => {
        const willOpen = !item.classList.contains('is-open');
        faqItems.forEach((other) => {
          if (other !== item) setItemState(other, false);
        });
        setItemState(item, willOpen);
      });
    });
  }

  /* Модальное окно политики конфиденциальности ---------------------------- */
  const privacyModal = $('#privacy-modal');
  if (privacyModal) {
    const closePrivacy = () => {
      if (typeof privacyModal.close === 'function') privacyModal.close();
      else privacyModal.removeAttribute('open');
    };

    const openPrivacy = () => {
      if (typeof privacyModal.showModal === 'function') {
        if (!privacyModal.open) privacyModal.showModal();
        document.body.classList.add('modal-open');
      } else {
        privacyModal.setAttribute('open', '');
      }
    };

    privacyModal.addEventListener('close', () => document.body.classList.remove('modal-open'));

    $$('[data-open-privacy]').forEach((el) => {
      el.addEventListener('click', (event) => {
        event.preventDefault();
        openPrivacy();
      });
    });

    $$('[data-close-privacy]', privacyModal).forEach((el) => el.addEventListener('click', closePrivacy));

    privacyModal.addEventListener('click', (event) => {
      if (event.target === privacyModal) closePrivacy();
    });
  }

  /* Форма заявки ---------------------------------------------------------- */
  const initLeadForm = () => {
    const form = $('#lead-form');
    if (!form) return () => {};

    const formCard = form.closest('.form-card');
    const intro = $('.form-card__intro', formCard);
    const successPanel = $('#form-success', formCard);
    const successTitle = $('#form-success-title', formCard);
    const successText = $('#form-success-text', formCard);
    const successHint = $('#form-success-hint', formCard);
    const successLink = $('#form-success-link', formCard);
    const successLinkLabel = $('#form-success-link-label', formCard);
    const resetButton = $('#form-reset', formCard);
    const submitButton = $('#form-submit', form);
    const submitText = $('.form__submit-text', submitButton);
    const alertBox = $('#form-alert', form);
    const alertText = $('#form-alert-text', form);

    const nameInput = form.elements.namedItem('name');
    const phoneInput = form.elements.namedItem('phone');
    const emailInput = form.elements.namedItem('email');
    const topicSelect = form.elements.namedItem('topic');
    const messageInput = form.elements.namedItem('message');
    const consentInput = form.elements.namedItem('consent');
    const honeypotInput = form.elements.namedItem('website');
    const messageCounter = $('#message-count', form);

    const MAX_MESSAGE = 1500;
    let isSubmitting = false;
    const isFileProtocol = window.location.protocol === 'file:';

    // Email для запасного сценария берём из ссылки в блоке контактов,
    // чтобы контакт менялся в одном месте HTML.
    const contactMailLink = $('.contact-list a[href^="mailto:"]');
    const contactEmail = contactMailLink
      ? contactMailLink.getAttribute('href').replace(/^mailto:/i, '').split('?')[0]
      : 'pravo.rnd.ed@yandex.ru';

    const digitsOnly = (value) => value.replace(/\D/g, '');

    const isPhoneValid = (value) => {
      let digits = digitsOnly(value);
      if (digits.length === 11 && digits[0] === '8') digits = `7${digits.slice(1)}`;
      return digits.length === 11 && digits[0] === '7';
    };

    const isEmailValid = (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);

    const validateControl = (control) => {
      const value = control.value.trim();
      switch (control.name) {
        case 'name':
          return value.length < 2 ? 'Пожалуйста, укажите имя (минимум 2 символа).' : '';
        case 'phone':
          return isPhoneValid(value) ? '' : 'Укажите телефон в формате +7 (951) 822-91-80.';
        case 'email':
          return isEmailValid(value) ? '' : 'Проверьте адрес электронной почты.';
        case 'consent':
          return control.checked ? '' : 'Нужно согласие на обработку данных, чтобы мы могли ответить.';
        default:
          return '';
      }
    };

    const setError = (control, message) => {
      const field = control.closest('.field');
      if (!field) return;
      field.classList.add('has-error');
      const errorEl = $('.field__error', field);
      if (errorEl && message) errorEl.textContent = message;
      control.setAttribute('aria-invalid', 'true');
    };

    const clearError = (control) => {
      const field = control.closest('.field');
      if (!field) return;
      field.classList.remove('has-error');
      control.removeAttribute('aria-invalid');
    };

    const revalidateIfNeeded = (control) => {
      const field = control.closest('.field');
      if (!field || !field.classList.contains('has-error')) return;
      if (validateControl(control) === '') clearError(control);
    };

    const formatPhone = (raw) => {
      let digits = digitsOnly(raw);
      if (!digits) return '';
      if (digits[0] === '8') digits = `7${digits.slice(1)}`;
      if (digits[0] !== '7') digits = `7${digits}`;
      digits = digits.slice(0, 11);

      let result = '+7';
      if (digits.length > 1) result += ` (${digits.slice(1, 4)}`;
      if (digits.length >= 5) result += `) ${digits.slice(4, 7)}`;
      if (digits.length >= 8) result += `-${digits.slice(7, 9)}`;
      if (digits.length >= 10) result += `-${digits.slice(9, 11)}`;
      return result;
    };

    const updateCounter = () => {
      if (!messageCounter || !messageInput) return;
      messageCounter.textContent = `${messageInput.value.length} / ${MAX_MESSAGE}`;
    };

    const refreshSelectStyle = () => {
      if (!topicSelect) return;
      topicSelect.classList.toggle('is-empty', topicSelect.value === '');
    };

    const hideAlert = () => {
      if (alertBox) alertBox.hidden = true;
    };

    const showAlert = (message) => {
      if (!alertBox) return;
      if (alertText && message) alertText.textContent = message;
      alertBox.hidden = false;
    };

    const setLoading = (loading) => {
      isSubmitting = loading;
      if (!submitButton) return;
      submitButton.disabled = loading;
      submitButton.classList.toggle('is-loading', loading);
      submitButton.setAttribute('aria-busy', String(loading));
      if (submitText) submitText.textContent = loading ? 'Отправляю…' : 'Отправить заявку';
    };

    // Запасной сценарий для статичной версии (index.html, открытый как файл,
    // или хостинг без backend): собираем готовое письмо в почтовую программу.
    const buildMailto = (payload) => {
      let topicLabel = 'не выбрана';
      if (topicSelect && topicSelect.value) {
        const selectedOption = topicSelect.options[topicSelect.selectedIndex];
        if (selectedOption) topicLabel = selectedOption.textContent.trim();
      }

      const subject = `Заявка на консультацию — ${payload.name}`;
      const lines = [
        `Имя: ${payload.name}`,
        `Телефон: ${payload.phone}`,
        payload.email ? `Email: ${payload.email}` : '',
        `Тема: ${topicLabel}`,
        payload.message ? `\nОписание ситуации:\n${payload.message}` : '',
        '\n—\nОтправлено с сайта юридической практики Дмитрия Михайловича Рытикова',
      ].filter(Boolean);

      return `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
    };

    const showSuccess = (mode, name, mailtoUrl = '') => {
      const cleanName = (name || '').replace(/\s+/g, ' ').trim();

      if (mode === 'sent') {
        if (successTitle) successTitle.textContent = 'Заявка принята';
        if (successText) {
          successText.textContent = `Спасибо, ${cleanName || 'друг'}! Мы получили вашу заявку и свяжемся с вами в течение рабочего дня.`;
        }
        if (successHint) {
          successHint.innerHTML = 'Если вопрос срочный — позвоните: <a href="tel:+79518229180">8 (951) 822-91-80</a>';
        }
        if (successLink) {
          successLink.className = 'btn btn--text';
          successLink.href = 'https://t.me/lcpravotvorets';
          successLink.target = '_blank';
          successLink.rel = 'noopener';
        }
        if (successLinkLabel) successLinkLabel.textContent = 'Написать в Telegram';
      } else {
        if (successTitle) successTitle.textContent = 'Осталось отправить письмо';
        if (successText) {
          successText.textContent = `${cleanName || 'Друг'}, заявка готова. Нажмите «Открыть письмо и отправить» — почтовая программа откроется с уже заполненным письмом, останется нажать «Отправить».`;
        }
        if (successHint) {
          successHint.innerHTML = 'Письмо не открылось? Напишите в <a href="https://t.me/lcpravotvorets" target="_blank" rel="noopener">Telegram @lcpravotvorets</a> или позвоните: <a href="tel:+79518229180">8 (951) 822-91-80</a>.';
        }
        if (successLink) {
          successLink.className = 'btn btn--primary';
          successLink.href = mailtoUrl;
          successLink.removeAttribute('target');
          successLink.removeAttribute('rel');
        }
        if (successLinkLabel) successLinkLabel.textContent = 'Открыть письмо и отправить';
      }

      form.hidden = true;
      if (intro) intro.hidden = true;
      if (successPanel) successPanel.hidden = false;
      if (formCard) formCard.classList.add('is-success');

      if (successPanel) {
        successPanel.focus({ preventScroll: true });
        // Мягко центрируем карточку с подтверждением, если она вне удобной зоны.
        const topAbs = successPanel.getBoundingClientRect().top + window.scrollY;
        const desired = topAbs - Math.max(92, (window.innerHeight - successPanel.offsetHeight) / 2);
        if (Math.abs(window.scrollY - desired) > 24) scrollToY(desired, 420);
      }
    };

    const resetForm = () => {
      form.reset();
      [nameInput, phoneInput, emailInput, consentInput].forEach(clearError);
      hideAlert();
      setLoading(false);
      refreshSelectStyle();
      updateCounter();

      if (successPanel) successPanel.hidden = true;
      if (intro) intro.hidden = false;
      form.hidden = false;
      if (formCard) formCard.classList.remove('is-success');
      if (nameInput) nameInput.focus({ preventScroll: true });
    };

    // Форматирование телефона
    if (phoneInput) {
      phoneInput.addEventListener('input', () => {
        phoneInput.value = formatPhone(phoneInput.value);
        revalidateIfNeeded(phoneInput);
      });
      phoneInput.addEventListener('blur', () => {
        if (digitsOnly(phoneInput.value).length <= 1) phoneInput.value = '';
      });
    }

    [nameInput, emailInput].forEach((control) => {
      if (!control) return;
      control.addEventListener('input', () => revalidateIfNeeded(control));
    });

    if (consentInput) {
      consentInput.addEventListener('change', () => revalidateIfNeeded(consentInput));
    }

    if (topicSelect) {
      topicSelect.addEventListener('change', refreshSelectStyle);
      refreshSelectStyle();
    }

    if (messageInput) {
      messageInput.addEventListener('input', updateCounter);
      updateCounter();
    }

    if (resetButton) resetButton.addEventListener('click', resetForm);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (isSubmitting) return;
      hideAlert();

      const controls = [nameInput, phoneInput, emailInput, consentInput].filter(Boolean);
      let firstInvalid = null;
      controls.forEach((control) => {
        const error = validateControl(control);
        if (error) {
          setError(control, error);
          if (!firstInvalid) firstInvalid = control;
        } else {
          clearError(control);
        }
      });

      if (firstInvalid) {
        firstInvalid.focus({ preventScroll: false });
        return;
      }

      const payload = {
        name: nameInput.value.trim(),
        phone: phoneInput.value.trim(),
        email: emailInput ? emailInput.value.trim() : '',
        topic: topicSelect ? topicSelect.value : '',
        message: messageInput ? messageInput.value.trim() : '',
        consent: Boolean(consentInput && consentInput.checked),
        website: honeypotInput ? honeypotInput.value : '',
      };

      // index.html открыт напрямую как файл — сервера нет, готовим письмо.
      if (isFileProtocol) {
        showSuccess('email', payload.name, buildMailto(payload));
        return;
      }

      setLoading(true);

      let response = null;
      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 8000);
        response = await fetch(form.getAttribute('action') || '/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        window.clearTimeout(timeoutId);
      } catch (error) {
        response = null;
      }

      // Сервер недоступен или сайт размещён как статика без /api/contact —
      // предлагаем отправить те же данные письмом через почтовую программу.
      if (!response || [404, 405, 501].includes(response.status)) {
        setLoading(false);
        showSuccess('email', payload.name, buildMailto(payload));
        return;
      }

      let data = null;
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }

      if (response.ok && data && data.ok) {
        setLoading(false);
        showSuccess('sent', payload.name);
        return;
      }

      setLoading(false);

      if (response.status === 429) {
        showAlert('Слишком много заявок подряд. Попробуйте через несколько минут или свяжитесь с нами напрямую.');
      } else if (data && typeof data.error === 'string' && data.error) {
        showAlert(data.error);
      } else {
        showAlert('Не удалось отправить заявку. Попробуйте ещё раз или свяжитесь с нами напрямую.');
      }
    });

    return resetForm;
  };

  const resetLeadForm = initLeadForm();

  /* Кнопки «Обсудить задачу» в карточках услуг ----------------------------- */
  const topicSelect = $('#topic');
  const formCard = $('.form-card');

  $$('[data-topic]').forEach((button) => {
    button.addEventListener('click', () => {
      const value = button.dataset.topic || '';

      if (topicSelect) {
        const hasOption = Array.from(topicSelect.options).some((option) => option.value === value);
        if (hasOption) {
          topicSelect.value = value;
          topicSelect.classList.toggle('is-empty', value === '');
          topicSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }

      if (formCard && formCard.classList.contains('is-success')) {
        resetLeadForm();
      }

      if (!formCard) return;

      // Показываем карточку формы сразу, без ожидания reveal-анимации,
      // чтобы прокрутка попала точно в цель.
      formCard.classList.add('is-visible');
      formCard.classList.remove('reveal');

      const nameInput = $('#name');
      const stacked = window.matchMedia('(max-width: 960px)').matches;
      const cardAbsTop = formCard.getBoundingClientRect().top + window.scrollY;
      const topOffset = stacked
        ? 82 // высота шапки + небольшой отступ
        : Math.max(96, (window.innerHeight - formCard.offsetHeight) / 2);
      const targetY = cardAbsTop - topOffset;

      scrollToY(targetY).then(() => {
        if (nameInput) nameInput.focus({ preventScroll: true });
      });
    });
  });
})();
