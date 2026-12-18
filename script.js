document.addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement;

  // ---- Theme Toggle ----
  const savedTheme = localStorage.getItem('portfolio-theme');
  if (savedTheme === 'light' || savedTheme === 'dark') {
    root.setAttribute('data-theme', savedTheme);
  }

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      root.setAttribute('data-theme', next);
      localStorage.setItem('portfolio-theme', next);
    });
  }

  // ---- Mobile Navigation ----
  const navToggle = document.getElementById('navToggle');
  const navLinks = document.getElementById('navLinks');

  if (navToggle && navLinks) {
    navToggle.addEventListener('click', () => {
      const isOpen = navLinks.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(isOpen));
    });

    navLinks.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        navLinks.classList.remove('open');
        navToggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // ---- Active Nav Highlight ----
  const sections = document.querySelectorAll('main section[id], #experience');
  const navItems = document.querySelectorAll('.nav-links a');

  const updateActiveNav = () => {
    const scrollY = window.scrollY + 140;
    let currentId = '';

    sections.forEach((sec) => {
      const top = sec.getBoundingClientRect().top + window.scrollY;
      if (scrollY >= top) {
        currentId = sec.id;
      }
    });

    navItems.forEach((item) => {
      const targetId = item.getAttribute('href').slice(1);
      item.classList.toggle('active', targetId === currentId);
    });
  };

  window.addEventListener('scroll', updateActiveNav, { passive: true });
  updateActiveNav();

  // ---- Smooth Scroll for Valid Anchors ----
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const href = anchor.getAttribute('href');
      if (!href || href.length <= 1) return;
      const target = document.getElementById(href.slice(1));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // ---- Resume Modal ----
  const resumeModal = document.getElementById('resumeModal');
  const openResumeBtn = document.getElementById('openResumeBtn');
  const closeResumeBtn = document.getElementById('closeResumeBtn');
  const printResumeBtn = document.getElementById('printResumeBtn');

  const openModal = () => {
    if (!resumeModal) return;
    resumeModal.hidden = false;
    document.body.style.overflow = 'hidden';
  };

  const closeModal = () => {
    if (!resumeModal) return;
    resumeModal.hidden = true;
    document.body.style.overflow = '';
  };

  if (openResumeBtn) openResumeBtn.addEventListener('click', openModal);
  if (closeResumeBtn) closeResumeBtn.addEventListener('click', closeModal);
  if (printResumeBtn) printResumeBtn.addEventListener('click', () => window.print());

  if (resumeModal) {
    resumeModal.addEventListener('click', (e) => {
      if (e.target === resumeModal) closeModal();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && resumeModal && !resumeModal.hidden) {
      closeModal();
    }
  });

  // ---- Contact & HR Hiring Form (Python/SQLite Backend + FormSubmit/mailto fallback) ----
  const RECIPIENT_EMAIL = 'shobhitkushwah12345@gmail.com';
  const FORMSUBMIT_ENDPOINT = `https://formsubmit.co/ajax/${RECIPIENT_EMAIL}`;

  const contactForm = document.getElementById('contactForm');
  const intentButtons = document.querySelectorAll('.intent-btn');
  const inquiryTypeInput = document.getElementById('inquiryType');
  const hrFields = document.getElementById('hrFields');
  const messageLabel = document.getElementById('messageLabel');
  const messageInput = document.getElementById('message');
  const formStatus = document.getElementById('formStatus');
  const submitBtn = document.getElementById('submitBtn');

  const setStatus = (type, text, mailtoHref = '') => {
    if (!formStatus) return;
    formStatus.hidden = false;
    formStatus.className = `form-status ${type}`;
    formStatus.textContent = text;
    if (mailtoHref) {
      formStatus.append(' ');
      const fallbackLink = document.createElement('a');
      fallbackLink.href = mailtoHref;
      fallbackLink.textContent = 'Open in Email App';
      formStatus.appendChild(fallbackLink);
    }
  };

  intentButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const intent = btn.dataset.intent;
      intentButtons.forEach((b) => b.classList.toggle('active', b === btn));

      const isHire = intent === 'hire';
      if (hrFields) hrFields.hidden = !isHire;
      if (inquiryTypeInput) {
        inquiryTypeInput.value = isHire ? 'Hire / Interview' : 'Project / General';
      }
      if (messageLabel) {
        messageLabel.textContent = isHire ? 'Role Details / Interview Message' : 'Message';
      }
      if (messageInput) {
        messageInput.placeholder = isHire
          ? 'Share role details, job link, stipend/CTC, or preferred interview time...'
          : 'Tell me about your project or question...';
      }
    });
  });

  if (contactForm) {
    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const honeypot = document.getElementById('honeypot');
      if (honeypot && honeypot.value.trim() !== '') return;

      const inquiryType = inquiryTypeInput ? inquiryTypeInput.value : 'General';
      const name = document.getElementById('name').value.trim();
      const email = document.getElementById('email').value.trim();
      const companyEl = document.getElementById('company');
      const roleEl = document.getElementById('role');
      const company = companyEl ? companyEl.value.trim() : '';
      const role = roleEl ? roleEl.value.trim() : '';
      const message = messageInput ? messageInput.value.trim() : '';

      const isHire = inquiryType === 'Hire / Interview';
      const subjectParts = [isHire ? '[HR Hiring]' : '[Portfolio]'];
      if (role) subjectParts.push(role);
      if (company) subjectParts.push(`at ${company}`);
      subjectParts.push(`— ${name}`);
      const emailSubject = subjectParts.join(' ');

      const plainLines = [
        `Inquiry Type: ${inquiryType}`,
        `Name: ${name}`,
        `Email: ${email}`,
        company ? `Company: ${company}` : null,
        role ? `Role: ${role}` : null,
        '',
        message,
      ].filter((line) => line !== null);

      const mailtoHref = `mailto:${RECIPIENT_EMAIL}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(plainLines.join('\n'))}`;

      if (window.location.protocol === 'file:') {
        setStatus('error', 'Please start the server (python server.py) or use your email app:', mailtoHref);
        window.location.href = mailtoHref;
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending...';
      }
      if (formStatus) formStatus.hidden = true;

      const resetAfterSuccess = () => {
        contactForm.reset();
        const activeBtn = document.querySelector('.intent-btn.active');
        if (activeBtn && inquiryTypeInput) {
          inquiryTypeInput.value = activeBtn.dataset.intent === 'hire' ? 'Hire / Interview' : 'Project / General';
        }
      };

      try {
        // 1) Try local/hosted Python + SQLite backend first
        const apiRes = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            inquiry_type: inquiryType,
            name,
            email,
            company,
            role,
            message,
            _honey: '',
          }),
        });

        if (apiRes.ok) {
          const apiData = await apiRes.json();
          if (apiData.ok) {
            const msg = apiData.email_sent
              ? "Sent! Saved to Shobhit's dashboard and delivered to his Gmail."
              : "Received! Saved to Shobhit's recruiter inbox.";
            setStatus('success', msg);
            resetAfterSuccess();
            return;
          }
        }

        // If static hosting returns 404/405/501, fall back to FormSubmit
        if (![404, 405, 501].includes(apiRes.status)) {
          const errData = await apiRes.json().catch(() => ({}));
          throw new Error(errData.detail || 'Submission failed');
        }

        const fsRes = await fetch(FORMSUBMIT_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            Inquiry_Type: inquiryType,
            Name: name,
            Email: email,
            Company: company || 'Not specified',
            Role: role || 'Not specified',
            Message: message,
            _subject: emailSubject,
            _replyto: email,
            _template: 'table',
          }),
        });

        const fsData = await fsRes.json().catch(() => ({}));
        if (!fsRes.ok || !(fsData.success === 'true' || fsData.success === true)) {
          throw new Error(fsData.message || 'Unable to send automatically');
        }

        setStatus('success', "Sent! Your details have been delivered to Shobhit's Gmail.");
        resetAfterSuccess();
      } catch (err) {
        setStatus(
          'error',
          `${err.message || 'Could not send automatically'} — please send via your email app:`,
          mailtoHref
        );
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Send Message';
        }
      }
    });
  }
});
