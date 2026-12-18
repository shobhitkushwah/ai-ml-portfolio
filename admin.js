document.addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement;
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

  const STORAGE_KEY = 'portfolio_admin_pw';
  const loginView = document.getElementById('loginView');
  const dashboardView = document.getElementById('dashboardView');
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');
  const adminPasswordInput = document.getElementById('adminPassword');

  const statTotal = document.getElementById('statTotal');
  const statHire = document.getElementById('statHire');
  const statNew = document.getElementById('statNew');
  const statReplied = document.getElementById('statReplied');
  const smtpSummary = document.getElementById('smtpSummary');
  const inquiryList = document.getElementById('inquiryList');
  const searchInput = document.getElementById('searchInput');
  const filterPills = document.getElementById('filterPills');

  const refreshBtn = document.getElementById('refreshBtn');
  const exportBtn = document.getElementById('exportBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  let adminPassword = sessionStorage.getItem(STORAGE_KEY) || '';
  let currentFilter = 'all';
  let allItems = [];

  const showLogin = (errorMsg = '') => {
    loginView.hidden = false;
    dashboardView.hidden = true;
    if (errorMsg) {
      loginError.hidden = false;
      loginError.textContent = errorMsg;
    } else {
      loginError.hidden = true;
    }
  };

  const showDashboard = () => {
    loginView.hidden = true;
    dashboardView.hidden = false;
  };

  const apiFetch = async (url, options = {}) => {
    const headers = {
      ...(options.headers || {}),
      'X-Admin-Password': adminPassword,
    };
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      sessionStorage.removeItem(STORAGE_KEY);
      adminPassword = '';
      showLogin('Session expired or invalid password.');
      throw new Error('Unauthorized');
    }
    return res;
  };

  const formatDate = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  const renderItems = () => {
    const q = (searchInput.value || '').trim().toLowerCase();
    const filtered = allItems.filter((item) => {
      const isHire = item.inquiry_type.toLowerCase().startsWith('hire');
      if (currentFilter === 'hire' && !isHire) return false;
      if (['new', 'reviewed', 'replied', 'archived'].includes(currentFilter) && item.status !== currentFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = `${item.name} ${item.email} ${item.company} ${item.role} ${item.message}`.toLowerCase();
      return haystack.includes(q);
    });

    inquiryList.replaceChildren();

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'inquiry-empty';
      empty.textContent = allItems.length === 0
        ? 'No inquiries yet. Submissions from your portfolio contact form will appear here.'
        : 'No inquiries match the current filter.';
      inquiryList.appendChild(empty);
      return;
    }

    filtered.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'inquiry-card';

      const head = document.createElement('div');
      head.className = 'inquiry-head';

      const identity = document.createElement('div');
      const titleRow = document.createElement('div');
      titleRow.className = 'inquiry-title-row';

      const nameEl = document.createElement('h3');
      nameEl.textContent = item.name;
      titleRow.appendChild(nameEl);

      const typeBadge = document.createElement('span');
      const isHire = item.inquiry_type.toLowerCase().startsWith('hire');
      typeBadge.className = `tag ${isHire ? 'tag-blue' : 'tag-slate'}`;
      typeBadge.textContent = item.inquiry_type;
      titleRow.appendChild(typeBadge);

      if (item.email_sent) {
        const mailBadge = document.createElement('span');
        mailBadge.className = 'tag tag-green';
        mailBadge.textContent = 'Gmail Sent';
        titleRow.appendChild(mailBadge);
      }

      identity.appendChild(titleRow);

      const subRow = document.createElement('p');
      subRow.className = 'inquiry-meta';
      const metaParts = [item.email];
      if (item.company) metaParts.push(item.company);
      if (item.role) metaParts.push(item.role);
      subRow.textContent = metaParts.join(' · ');
      identity.appendChild(subRow);

      const rightHead = document.createElement('div');
      rightHead.className = 'inquiry-time';
      rightHead.textContent = formatDate(item.created_at);

      head.appendChild(identity);
      head.appendChild(rightHead);
      card.appendChild(head);

      const msgEl = document.createElement('p');
      msgEl.className = 'inquiry-message';
      msgEl.textContent = item.message;
      card.appendChild(msgEl);

      const actions = document.createElement('div');
      actions.className = 'inquiry-actions';

      const leftActions = document.createElement('div');
      leftActions.className = 'inquiry-action-group';

      const replyLink = document.createElement('a');
      replyLink.className = 'btn-small';
      replyLink.href = `mailto:${item.email}?subject=${encodeURIComponent(`Re: ${item.role || item.inquiry_type} — Shobhit Singh Kushwah`)}`;
      replyLink.textContent = 'Reply via Email';
      leftActions.appendChild(replyLink);

      const statusSelect = document.createElement('select');
      statusSelect.className = 'status-select';
      statusSelect.setAttribute('aria-label', `Status for ${item.name}`);
      ['new', 'reviewed', 'replied', 'archived'].forEach((st) => {
        const opt = document.createElement('option');
        opt.value = st;
        opt.textContent = st.charAt(0).toUpperCase() + st.slice(1);
        if (item.status === st) opt.selected = true;
        statusSelect.appendChild(opt);
      });
      statusSelect.addEventListener('change', async () => {
        const prev = item.status;
        item.status = statusSelect.value;
        try {
          const res = await apiFetch(`/api/admin/inquiries/${item.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: statusSelect.value }),
          });
          if (!res.ok) throw new Error('Update failed');
          await loadInquiries();
        } catch {
          item.status = prev;
          statusSelect.value = prev;
        }
      });
      leftActions.appendChild(statusSelect);

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn-small btn-danger';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', async () => {
        try {
          const res = await apiFetch(`/api/admin/inquiries/${item.id}`, { method: 'DELETE' });
          if (res.ok) await loadInquiries();
        } catch {
          // handled by apiFetch on 401
        }
      });

      actions.appendChild(leftActions);
      actions.appendChild(deleteBtn);
      card.appendChild(actions);

      inquiryList.appendChild(card);
    });
  };

  const loadInquiries = async () => {
    const res = await apiFetch('/api/admin/inquiries');
    if (!res.ok) return;
    const data = await res.json();
    allItems = data.items || [];

    statTotal.textContent = String(data.counts.total || 0);
    statHire.textContent = String(data.counts.hire || 0);
    statNew.textContent = String(data.counts.new || 0);
    statReplied.textContent = String(data.counts.replied || 0);

    smtpSummary.textContent = data.smtp_configured
      ? `Gmail alerts active for ${data.gmail_user} · SQLite DB connected`
      : `Saved in SQLite DB · Set GMAIL_APP_PASSWORD in .env to also receive instant Gmail alerts`;

    renderItems();
  };

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = adminPasswordInput.value;
      loginError.hidden = true;
      try {
        const res = await fetch('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: pw }),
        });
        if (!res.ok) {
          showLogin('Incorrect password. Default is shobhit2026 unless changed in .env.');
          return;
        }
        adminPassword = pw;
        sessionStorage.setItem(STORAGE_KEY, pw);
        showDashboard();
        await loadInquiries();
      } catch {
        showLogin('Cannot reach server. Make sure python server.py is running.');
      }
    });
  }

  if (filterPills) {
    filterPills.querySelectorAll('.intent-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentFilter = btn.dataset.filter || 'all';
        filterPills.querySelectorAll('.intent-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderItems();
      });
    });
  }

  if (searchInput) searchInput.addEventListener('input', renderItems);
  if (refreshBtn) refreshBtn.addEventListener('click', loadInquiries);

  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      const res = await apiFetch('/api/admin/export');
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'portfolio-inquiries.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      sessionStorage.removeItem(STORAGE_KEY);
      adminPassword = '';
      adminPasswordInput.value = '';
      showLogin();
    });
  }

  if (adminPassword) {
    showDashboard();
    loadInquiries().catch(() => {});
  } else {
    showLogin();
  }
});
