(() => {
  const VARS_STORAGE_KEY = 'mp_api_vars_v1';
  const THEME_STORAGE_KEY = 'mp_api_theme_v1';
  const HISTORY_STORAGE_KEY = 'mp_api_history_v1';
  const GUIDE_COLLAPSED_KEY = 'mp_api_guide_collapsed_v1';
  const GUIDE_DONE_KEY = 'mp_api_guide_done_v1';
  const LAST_AUTH_VAR_KEY = 'mp_api_last_auth_v1';

  const FIELD_ENUMS = {
    payment_scheme: ['dp_50', 'full_payment'],
    order_status: ['menunggu_dp', 'dalam_produksi', 'siap_kirim', 'selesai', 'dibatalkan'],
    payment_type: ['dp', 'pelunasan', 'tambahan'],
    method: ['transfer', 'tunai', 'qris', 'lainnya'],
  };

  const LONG_TEXT_FIELDS = new Set([
    'message',
    'description',
    'content',
    'address',
    'shipping_address',
    'note',
    'admin_notes',
    'customer_notes',
  ]);

  const TUTORIAL_STEPS = [
    {
      shortTitle: 'Cek Koneksi',
      title: 'Langkah 1: Cek Koneksi Backend & Database',
      summary:
        'Pastikan backend dan koneksi database Supabase dalam status siap sebelum mulai menguji endpoint lain.',
      bullets: [
        'Pilih endpoint Health Check (GET {{base_url}}/health) di folder 01 Health & Store.',
        'Klik tombol Send (atau tekan Ctrl+Enter / Cmd+Enter).',
        'Pastikan status response adalah 200 OK dengan isi data.status = "ok" dan data.database = "up".',
      ],
      tip: 'Base URL otomatis mengarah ke server tempat dashboard ini dibuka (saat live di Vercel atau saat jalan di localhost).',
      actionLabel: 'Coba: Buka Health Check',
      actionType: 'health',
    },
    {
      shortTitle: 'Login & Token',
      title: 'Langkah 2: Login untuk Mengisi Token JWT Otomatis',
      summary:
        'Endpoint bertanda Customer atau Admin membutuhkan header Authorization Bearer token. Dashboard ini menangkap token secara otomatis saat login berhasil.',
      bullets: [
        'Buka folder 02 Auth, pilih Register Customer atau Login (POST {{base_url}}/auth/login).',
        'Ubah email dan password pada tab Body sesuai akun customer atau admin.',
        'Klik Send. Jika berhasil, dashboard otomatis mengisi {{token}} atau {{admin_token}} dan indikator pill di atas berubah menjadi Aktif.',
      ],
      tip: 'Anda bisa menyimpan dua token sekaligus (Customer Token dan Admin Token) sehingga mudah berpindah menguji hak akses.',
      actionLabel: 'Coba: Buka Endpoint Login',
      actionType: 'login',
    },
    {
      shortTitle: 'Atur Variables',
      title: 'Langkah 3: Atur Variables & ID Dinamis',
      summary:
        'Path seperti /products/{{product_id}} atau /orders/{{order_id}} memakai variable yang nilainya bisa diganti satu kali di menu Variables & Auth.',
      bullets: [
        'Klik tombol Variables & Auth di pojok kanan atas (atau klik pill Customer/Admin Token).',
        'Sesuaikan product_id, order_id, customer_id, category_id, payment_id, notification_id, atau testimonial_id sesuai ID dari hasil response list.',
        'Klik Simpan. Semua perubahan tersimpan di localStorage browser Anda.',
      ],
      tip: 'Di bawah kolom URL selalu tampil baris URL Terresolusi agar Anda bisa mengecek hasil penggantian {{variable}} sebelum menekan Send.',
      actionLabel: 'Coba: Buka Variables & Auth',
      actionType: 'vars',
    },
    {
      shortTitle: 'Uji Endpoint',
      title: 'Langkah 4: Filter Hak Akses, Edit Request & Baca Response',
      summary:
        'Gunakan sidebar untuk mencari endpoint dan menyaring hak akses, lalu ubah parameter atau body sesuai kebutuhan fitur frontend.',
      bullets: [
        'Gunakan kotak pencarian dan tombol filter Public / Customer / Admin di sidebar kiri.',
        'Tab Params sinkron dua arah dengan query string URL (?page=1&limit=10). Tab Body memakai Form Field atau Upload File (multipart/form-data) lengkap dengan pratinjau foto untuk endpoint gambar.',
        'Panel Response di bawah menampilkan status HTTP, latency (ms), ukuran payload, headers, serta 15 riwayat request di tab History.',
      ],
      tip: 'Khusus endpoint Export Orders CSV, tombol Download CSV akan muncul otomatis di bar response.',
      actionLabel: 'Coba: Buka List Products',
      actionType: 'test',
    },
    {
      shortTitle: 'Salin Kode FE',
      title: 'Langkah 5: Salin Snippet Axios / Fetch / cURL ke Project FE',
      summary:
        'Setelah request dan payload sesuai, langsung salin kode integrasi yang sudah terisi URL terresolusi, header Authorization, dan JSON body.',
      bullets: [
        'Buka tab Code di bagian request.',
        'Pilih format Axios, Fetch, atau cURL sesuai library HTTP yang dipakai frontend.',
        'Klik Copy Code untuk menyalin, atau klik Download Postman JSON di header atas jika ingin impor ke aplikasi desktop Postman.',
      ],
      tip: 'Di project frontend React/Next/Vite, simpan base URL ke env (misalnya VITE_API_URL) dan kirim token lewat interceptor Axios.',
      actionLabel: 'Coba: Buka Tab Code',
      actionType: 'code',
    },
  ];

  const state = {
    collection: null,
    endpoints: [],
    activeId: null,
    roleFilter: 'all',
    searchQuery: '',
    reqTab: 'params',
    resTab: 'body',
    bodyMode: 'form',
    bodyKind: 'json',
    bodyData: null,
    formDataFields: [],
    codeLang: 'axios',
    variables: {},
    defaultVariables: {},
    params: [],
    headers: [],
    history: [],
    guideCollapsed: false,
    guideDone: {},
    tutorialStepIndex: 0,
    lastAuthVar: 'token',
    lastResponseText: '',
    lastCsvText: '',
    lastCsvFilename: 'orders-export.csv',
    abortController: null,
  };

  const els = {
    html: document.documentElement,
    sidebar: document.getElementById('sidebar'),
    sidebarToggle: document.getElementById('sidebar-toggle'),
    drawerBackdrop: document.getElementById('drawer-backdrop'),
    endpointCount: document.getElementById('endpoint-count'),
    endpointSearch: document.getElementById('endpoint-search'),
    collectionTree: document.getElementById('collection-tree'),
    roleChips: document.querySelectorAll('[data-role-filter]'),
    customerPill: document.getElementById('customer-token-pill'),
    adminPill: document.getElementById('admin-token-pill'),
    openVarsBtn: document.getElementById('open-vars-btn'),
    themeToggle: document.getElementById('theme-toggle'),
    activeRoleBadge: document.getElementById('active-role-badge'),
    activeEndpointName: document.getElementById('active-endpoint-name'),
    activeFolderName: document.getElementById('active-folder-name'),
    requestForm: document.getElementById('request-form'),
    reqMethod: document.getElementById('req-method'),
    reqUrl: document.getElementById('req-url'),
    sendBtn: document.getElementById('send-btn'),
    cancelBtn: document.getElementById('cancel-btn'),
    resolvedUrlPreview: document.getElementById('resolved-url-preview'),
    reqTabBtns: document.querySelectorAll('[data-req-tab]'),
    resTabBtns: document.querySelectorAll('[data-res-tab]'),
    codeLangBtns: document.querySelectorAll('[data-code-lang]'),
    paramsCount: document.getElementById('params-count'),
    headersCount: document.getElementById('headers-count'),
    paramsTbody: document.getElementById('params-tbody'),
    headersTbody: document.getElementById('headers-tbody'),
    addParamBtn: document.getElementById('add-param-btn'),
    addHeaderBtn: document.getElementById('add-header-btn'),
    reqBody: document.getElementById('req-body'),
    bodyError: document.getElementById('body-error'),
    formatBodyBtn: document.getElementById('format-body-btn'),
    addBodyFieldBtn: document.getElementById('add-body-field-btn'),
    bodyFormContainer: document.getElementById('body-form-container'),
    bodyModeBtns: document.querySelectorAll('[data-body-mode]'),
    codeSnippet: document.getElementById('code-snippet'),
    copyCodeBtn: document.getElementById('copy-code-btn'),
    resStatus: document.getElementById('res-status'),
    resTime: document.getElementById('res-time'),
    resSize: document.getElementById('res-size'),
    downloadCsvBtn: document.getElementById('download-csv-btn'),
    copyResBtn: document.getElementById('copy-res-btn'),
    resEmpty: document.getElementById('res-empty'),
    resBody: document.getElementById('res-body'),
    resHeadersCount: document.getElementById('res-headers-count'),
    resHeadersTbody: document.getElementById('res-headers-tbody'),
    historyCount: document.getElementById('history-count'),
    resHistory: document.getElementById('res-history'),
    clearHistoryBtn: document.getElementById('clear-history-btn'),
    varsModal: document.getElementById('vars-modal'),
    varsForm: document.getElementById('vars-form'),
    varsFields: document.getElementById('vars-fields'),
    closeVarsBtn: document.getElementById('close-vars-btn'),
    cancelVarsBtn: document.getElementById('cancel-vars-btn'),
    clearTokensBtn: document.getElementById('clear-tokens-btn'),
    resetVarsBtn: document.getElementById('reset-vars-btn'),
    openGuideBtn: document.getElementById('open-guide-btn'),
    openGuideModalBtn: document.getElementById('open-guide-modal-btn'),
    toggleGuideBtn: document.getElementById('toggle-guide-btn'),
    guideProgress: document.getElementById('guide-progress'),
    guideStepsStrip: document.getElementById('guide-steps-strip'),
    guideStepBtns: document.querySelectorAll('[data-step-index]'),
    tutorialModal: document.getElementById('tutorial-modal'),
    tutorialStepCounter: document.getElementById('tutorial-step-counter'),
    tutorialTitle: document.getElementById('tutorial-title'),
    tutorialStepper: document.getElementById('tutorial-stepper'),
    tutorialBody: document.getElementById('tutorial-body'),
    tutorialTip: document.getElementById('tutorial-tip'),
    closeTutorialBtn: document.getElementById('close-tutorial-btn'),
    tutorialPrevBtn: document.getElementById('tutorial-prev-btn'),
    tutorialActionBtn: document.getElementById('tutorial-action-btn'),
    tutorialNextBtn: document.getElementById('tutorial-next-btn'),
    toast: document.getElementById('toast'),
  };

  let toastTimer = null;

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 3200);
  }

  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    els.html.setAttribute('data-theme', resolved);
    els.themeToggle.textContent = resolved === 'dark' ? 'Mode Terang' : 'Mode Gelap';
    try {
      localStorage.setItem(THEME_STORAGE_KEY, resolved);
    } catch (_err) {
      // Ignore storage errors in restricted contexts.
    }
  }

  function initTheme() {
    let saved = 'light';
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === 'dark' || stored === 'light') {
        saved = stored;
      }
    } catch (_err) {
      saved = 'light';
    }
    applyTheme(saved);
  }

  function interpolate(text, vars) {
    return String(text || '').replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key) =>
      Object.hasOwn(vars, key) ? String(vars[key]) : match
    );
  }

  function inferRole(request) {
    const rawUrl = typeof request.url === 'string' ? request.url : request.url?.raw || '';
    const authHeader = (request.header || []).find(
      (h) => String(h.key || '').toLowerCase() === 'authorization'
    );
    const authValue = String(authHeader?.value || '');
    if (rawUrl.includes('/auth/me') || rawUrl.includes('/auth/logout')) {
      return 'Auth';
    }
    if (
      authValue.includes('{{admin_token}}') ||
      rawUrl.includes('/admin/') ||
      rawUrl.includes('/chatbot/owner')
    ) {
      return 'Admin';
    }
    if (authValue.includes('{{token}}')) {
      return 'Customer';
    }
    return 'Public';
  }

  function formatBytes(bytes) {
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function loadStoredVariables(collectionVars) {
    const defaults = {};
    for (const entry of collectionVars || []) {
      defaults[entry.key] = entry.key === 'base_url' ? `${window.location.origin}/api/v1` : entry.value || '';
    }
    state.defaultVariables = { ...defaults };

    let saved = {};
    try {
      const raw = localStorage.getItem(VARS_STORAGE_KEY);
      if (raw) {
        saved = JSON.parse(raw);
      }
    } catch (_err) {
      saved = {};
    }

    state.variables = {
      ...defaults,
      ...(saved && typeof saved === 'object' ? saved : {}),
    };
    if (!state.variables.base_url) {
      state.variables.base_url = defaults.base_url;
    }

    try {
      const storedLastAuth = localStorage.getItem(LAST_AUTH_VAR_KEY);
      if (storedLastAuth === 'token' || storedLastAuth === 'admin_token') {
        state.lastAuthVar = storedLastAuth;
      }
    } catch (_err) {
      state.lastAuthVar = 'token';
    }
  }

  function loadGuideState() {
    try {
      state.guideCollapsed = localStorage.getItem(GUIDE_COLLAPSED_KEY) === 'true';
      const rawDone = localStorage.getItem(GUIDE_DONE_KEY);
      if (rawDone) {
        const parsed = JSON.parse(rawDone);
        if (parsed && typeof parsed === 'object') {
          state.guideDone = parsed;
        }
      }
    } catch (_err) {
      state.guideCollapsed = false;
      state.guideDone = {};
    }
    applyGuideCollapsed();
    renderGuideStrip();
  }

  function persistGuideState() {
    try {
      localStorage.setItem(GUIDE_COLLAPSED_KEY, String(state.guideCollapsed));
      localStorage.setItem(GUIDE_DONE_KEY, JSON.stringify(state.guideDone));
    } catch (_err) {
      // Ignore storage failures.
    }
  }

  function applyGuideCollapsed() {
    els.guideStepsStrip.hidden = state.guideCollapsed;
    els.toggleGuideBtn.setAttribute('aria-expanded', String(!state.guideCollapsed));
    els.toggleGuideBtn.textContent = state.guideCollapsed ? 'Tampilkan' : 'Sembunyikan';
  }

  function renderGuideStrip() {
    let completed = 0;
    els.guideStepBtns.forEach((btn) => {
      const idx = String(btn.dataset.stepIndex);
      const isDone = Boolean(state.guideDone[idx]);
      if (isDone) {
        completed += 1;
      }
      btn.classList.toggle('is-done', isDone);
      const statusEl = btn.querySelector('[data-step-status]');
      if (statusEl) {
        statusEl.textContent = isDone ? 'Selesai' : 'Belum';
      }
    });
    els.guideProgress.textContent = `${completed}/${TUTORIAL_STEPS.length} langkah selesai`;
  }

  function markGuideStepDone(index) {
    const key = String(index);
    if (state.guideDone[key]) {
      return;
    }
    state.guideDone[key] = true;
    persistGuideState();
    renderGuideStrip();
    if (!els.tutorialModal.hidden) {
      renderTutorialModal();
    }
  }

  function renderTutorialModal() {
    const idx = state.tutorialStepIndex;
    const step = TUTORIAL_STEPS[idx];
    els.tutorialStepCounter.textContent = `Langkah ${idx + 1} dari ${TUTORIAL_STEPS.length}`;
    els.tutorialTitle.textContent = step.title;

    els.tutorialStepper.replaceChildren();
    TUTORIAL_STEPS.forEach((item, i) => {
      const dotBtn = document.createElement('button');
      dotBtn.type = 'button';
      const isDone = Boolean(state.guideDone[String(i)]);
      dotBtn.className = `tutorial-step-dot${i === idx ? ' is-active' : ''}${isDone ? ' is-done' : ''}`;
      if (i === idx) {
        dotBtn.setAttribute('aria-current', 'step');
      }

      const numSpan = document.createElement('span');
      numSpan.className = 'tutorial-dot-num';
      numSpan.textContent = `${i + 1}.`;

      const labelSpan = document.createElement('span');
      labelSpan.className = 'tutorial-dot-label';
      labelSpan.textContent = item.shortTitle;

      dotBtn.append(numSpan, labelSpan);
      dotBtn.addEventListener('click', () => {
        state.tutorialStepIndex = i;
        renderTutorialModal();
      });
      els.tutorialStepper.appendChild(dotBtn);
    });

    els.tutorialBody.replaceChildren();
    const summaryP = document.createElement('p');
    summaryP.className = 'tutorial-summary';
    summaryP.textContent = step.summary;
    els.tutorialBody.appendChild(summaryP);

    const ul = document.createElement('ul');
    ul.className = 'tutorial-list';
    for (const bullet of step.bullets) {
      const li = document.createElement('li');
      li.textContent = bullet;
      ul.appendChild(li);
    }
    els.tutorialBody.appendChild(ul);

    els.tutorialTip.textContent = `Tips: ${step.tip}`;
    els.tutorialPrevBtn.disabled = idx === 0;
    els.tutorialNextBtn.textContent = idx === TUTORIAL_STEPS.length - 1 ? 'Selesai' : 'Lanjut';
    els.tutorialActionBtn.textContent = step.actionLabel;
  }

  function openTutorialModal(stepIndex = 0) {
    const safeIdx = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, Number(stepIndex) || 0));
    state.tutorialStepIndex = safeIdx;
    renderTutorialModal();
    els.tutorialModal.hidden = false;
  }

  function closeTutorialModal() {
    els.tutorialModal.hidden = true;
  }

  function findEndpointByUrlFragment(fragment, method = null) {
    return state.endpoints.find((ep) => {
      const matchesUrl = ep.rawUrl.includes(fragment);
      const matchesMethod = method ? ep.method === method : true;
      return matchesUrl && matchesMethod;
    });
  }

  function runTutorialAction() {
    const step = TUTORIAL_STEPS[state.tutorialStepIndex];
    closeTutorialModal();

    if (step.actionType === 'health') {
      const ep = findEndpointByUrlFragment('/health', 'GET');
      if (ep) {
        selectEndpoint(ep);
      }
      showToast('Klik Send untuk menguji koneksi ke server & database');
      return;
    }

    if (step.actionType === 'login') {
      const ep = findEndpointByUrlFragment('/auth/login', 'POST');
      if (ep) {
        selectEndpoint(ep);
        setReqTab('body');
      }
      showToast('Isi email & password lalu klik Send untuk auto-capture token');
      return;
    }

    if (step.actionType === 'vars') {
      openVarsModal('base_url');
      return;
    }

    if (step.actionType === 'test') {
      const ep = findEndpointByUrlFragment('/products?', 'GET') || findEndpointByUrlFragment('/products', 'GET');
      if (ep) {
        selectEndpoint(ep);
        setReqTab('params');
      }
      showToast('Ubah query di tab Params lalu klik Send');
      return;
    }

    if (step.actionType === 'code') {
      setReqTab('code');
      showToast('Pilih Axios, Fetch, atau cURL lalu klik Copy Code');
    }
  }

  function persistVariables() {
    try {
      localStorage.setItem(VARS_STORAGE_KEY, JSON.stringify(state.variables));
    } catch (_err) {
      // Ignore storage failures.
    }
    updateTokenPills();
    updateResolvedPreview();
    renderCodeSnippet();
  }

  function updateTokenPills() {
    const customerSet = Boolean(String(state.variables.token || '').trim());
    const adminSet = Boolean(String(state.variables.admin_token || '').trim());

    els.customerPill.classList.toggle('is-set', customerSet);
    els.customerPill.querySelector('[data-token-state]').textContent = customerSet ? 'Aktif' : 'Belum diset';

    els.adminPill.classList.toggle('is-set', adminSet);
    els.adminPill.querySelector('[data-token-state]').textContent = adminSet ? 'Aktif' : 'Belum diset';
  }

  function parseQueryToParams(rawUrl) {
    const qIndex = rawUrl.indexOf('?');
    if (qIndex === -1) {
      return [];
    }
    const queryPart = rawUrl.slice(qIndex + 1);
    if (!queryPart) {
      return [];
    }
    return queryPart
      .split('&')
      .filter(Boolean)
      .map((pair) => {
        const eqIdx = pair.indexOf('=');
        const key = eqIdx === -1 ? pair : pair.slice(0, eqIdx);
        const value = eqIdx === -1 ? '' : pair.slice(eqIdx + 1);
        return {
          enabled: true,
          key: decodeURIComponent(key.replace(/\+/g, ' ')),
          value: decodeURIComponent(value.replace(/\+/g, ' ')),
        };
      });
  }

  function syncUrlFromParams() {
    const currentUrl = els.reqUrl.value || '';
    const qIdx = currentUrl.indexOf('?');
    const basePart = qIdx === -1 ? currentUrl : currentUrl.slice(0, qIdx);
    const activeParams = state.params.filter((p) => p.enabled && p.key.trim() !== '');

    if (activeParams.length === 0) {
      els.reqUrl.value = basePart;
    } else {
      const serialized = activeParams
        .map((p) => `${encodeURIComponent(p.key.trim())}=${encodeURIComponent(p.value)}`)
        .join('&');
      els.reqUrl.value = `${basePart}?${serialized}`;
    }

    updateResolvedPreview();
    renderCodeSnippet();
  }

  function renderKvTable(tbody, rows, countEl, onUpdate) {
    countEl.textContent = String(rows.filter((r) => r.enabled && r.key.trim()).length);
    tbody.replaceChildren();

    if (rows.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 4;
      td.className = 'empty-cell';
      td.textContent = 'Belum ada entri.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    rows.forEach((row, index) => {
      const tr = document.createElement('tr');

      const tdCheck = document.createElement('td');
      tdCheck.className = 'col-check';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = row.enabled;
      check.setAttribute('aria-label', 'Aktifkan baris');
      check.addEventListener('change', () => {
        row.enabled = check.checked;
        onUpdate();
      });
      tdCheck.appendChild(check);

      const tdKey = document.createElement('td');
      const keyInput = document.createElement('input');
      keyInput.type = 'text';
      keyInput.className = 'kv-input';
      keyInput.value = row.key;
      keyInput.placeholder = 'key';
      keyInput.addEventListener('input', () => {
        row.key = keyInput.value;
        onUpdate();
      });
      tdKey.appendChild(keyInput);

      const tdVal = document.createElement('td');
      const valInput = document.createElement('input');
      valInput.type = 'text';
      valInput.className = 'kv-input';
      valInput.value = row.value;
      valInput.placeholder = 'value';
      valInput.addEventListener('input', () => {
        row.value = valInput.value;
        onUpdate();
      });
      tdVal.appendChild(valInput);

      const tdAct = document.createElement('td');
      tdAct.className = 'col-act';
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-small btn-secondary';
      delBtn.textContent = 'Hapus';
      delBtn.addEventListener('click', () => {
        rows.splice(index, 1);
        renderKvTable(tbody, rows, countEl, onUpdate);
        onUpdate();
      });
      tdAct.appendChild(delBtn);

      tr.append(tdCheck, tdKey, tdVal, tdAct);
      tbody.appendChild(tr);
    });
  }

  function updateResolvedPreview() {
    els.resolvedUrlPreview.textContent = interpolate(els.reqUrl.value, state.variables) || '-';
  }

  function validateBodyJson() {
    if (state.bodyKind === 'formdata') {
      els.bodyError.textContent = '';
      return true;
    }
    const method = els.reqMethod.value;
    const raw = els.reqBody.value.trim();
    if (method === 'GET' || method === 'DELETE' || raw === '') {
      els.bodyError.textContent = '';
      return true;
    }
    try {
      JSON.parse(raw);
      els.bodyError.textContent = '';
      return true;
    } catch (err) {
      els.bodyError.textContent = `JSON tidak valid: ${err.message}`;
      return false;
    }
  }

  function isSharedAuthEndpoint() {
    const rawUrl = els.reqUrl.value || '';
    const active = state.endpoints.find((ep) => ep.id === state.activeId);
    return (
      active?.role === 'Auth' ||
      rawUrl.includes('/auth/me') ||
      rawUrl.includes('/auth/logout')
    );
  }

  function resolveEffectiveAuthVar() {
    const hasCustomer = Boolean(String(state.variables.token || '').trim());
    const hasAdmin = Boolean(String(state.variables.admin_token || '').trim());
    if (state.lastAuthVar === 'admin_token' && hasAdmin) {
      return 'admin_token';
    }
    if (state.lastAuthVar === 'token' && hasCustomer) {
      return 'token';
    }
    if (hasCustomer) {
      return 'token';
    }
    if (hasAdmin) {
      return 'admin_token';
    }
    return 'token';
  }

  function syncBodyFromData() {
    els.reqBody.value = state.bodyData ? JSON.stringify(state.bodyData, null, 2) : '';
    els.bodyError.textContent = '';
    renderCodeSnippet();
  }

  function createEmptyItemTemplate(sampleItem) {
    if (!sampleItem || typeof sampleItem !== 'object' || Array.isArray(sampleItem)) {
      return '';
    }
    const copy = {};
    for (const [k, v] of Object.entries(sampleItem)) {
      if (typeof v === 'number') {
        copy[k] = k === 'quantity' ? 1 : 0;
      } else if (typeof v === 'boolean') {
        copy[k] = false;
      } else {
        copy[k] = '';
      }
    }
    return copy;
  }

  function createScalarControl({ key, value, onChange, fieldId }) {
    if (typeof value === 'boolean') {
      const label = document.createElement('label');
      label.className = 'body-checkbox-wrap';

      const checkbox = document.createElement('input');
      checkbox.id = fieldId;
      checkbox.type = 'checkbox';
      checkbox.checked = value;

      const textSpan = document.createElement('span');
      textSpan.textContent = value ? 'true' : 'false';

      checkbox.addEventListener('change', () => {
        textSpan.textContent = checkbox.checked ? 'true' : 'false';
        onChange(checkbox.checked);
      });

      label.append(checkbox, textSpan);
      return { control: label, typeLabel: 'boolean', isWide: false };
    }

    if (Array.isArray(FIELD_ENUMS[key])) {
      const select = document.createElement('select');
      select.id = fieldId;
      select.className = 'select';
      const options = [...FIELD_ENUMS[key]];
      if (value && !options.includes(String(value))) {
        options.unshift(String(value));
      }
      for (const optVal of options) {
        const opt = document.createElement('option');
        opt.value = optVal;
        opt.textContent = optVal;
        select.appendChild(opt);
      }
      select.value = String(value ?? options[0]);
      select.addEventListener('change', () => onChange(select.value));
      return { control: select, typeLabel: 'enum', isWide: false };
    }

    if (typeof value === 'number') {
      const input = document.createElement('input');
      input.id = fieldId;
      input.type = 'number';
      input.className = 'input';
      input.value = String(value);
      input.addEventListener('input', () => {
        const rawNum = input.value.trim();
        onChange(rawNum === '' ? 0 : Number(rawNum));
      });
      return { control: input, typeLabel: 'number', isWide: false };
    }

    if (LONG_TEXT_FIELDS.has(key)) {
      const textarea = document.createElement('textarea');
      textarea.id = fieldId;
      textarea.className = 'input body-textarea';
      textarea.value = value == null ? '' : String(value);
      textarea.addEventListener('input', () => onChange(textarea.value));
      return { control: textarea, typeLabel: 'text', isWide: true };
    }

    const input = document.createElement('input');
    input.id = fieldId;
    input.type = key === 'email' ? 'email' : 'text';
    input.className = 'input';
    input.value = value == null ? '' : String(value);
    if (key === 'shipping_province' || key === 'province') {
      input.setAttribute('list', 'province-suggestions');
    }
    input.addEventListener('input', () => onChange(input.value));
    return { control: input, typeLabel: 'string', isWide: false };
  }

  function renderFieldBlock({ key, value, onChange, prefix }) {
    const fieldId = `body-field-${prefix}-${key}`;
    const { control, typeLabel, isWide } = createScalarControl({
      key,
      value,
      onChange,
      fieldId,
    });

    const wrap = document.createElement('div');
    wrap.className = `body-field${isWide ? ' body-field-wide' : ''}`;

    const head = document.createElement('div');
    head.className = 'body-field-head';

    const label = document.createElement('label');
    label.className = 'body-field-label';
    label.htmlFor = fieldId;
    label.textContent = key;

    const tag = document.createElement('span');
    tag.className = 'type-tag';
    tag.textContent = typeLabel;

    head.append(label, tag);
    wrap.append(head, control);
    return wrap;
  }

  function renderArrayFieldSection(key, items) {
    const section = document.createElement('div');
    section.className = 'body-array-section';

    const header = document.createElement('div');
    header.className = 'body-array-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'body-field-head';
    const titleLabel = document.createElement('span');
    titleLabel.className = 'body-field-label';
    titleLabel.textContent = `${key} (${items.length} item)`;
    const tag = document.createElement('span');
    tag.className = 'type-tag';
    tag.textContent = 'array';
    titleWrap.append(titleLabel, tag);

    const addItemBtn = document.createElement('button');
    addItemBtn.type = 'button';
    addItemBtn.className = 'btn btn-small btn-secondary';
    addItemBtn.textContent = '+ Tambah Item';
    addItemBtn.addEventListener('click', () => {
      items.push(createEmptyItemTemplate(items[0]));
      syncBodyFromData();
      renderBodyForm();
    });

    header.append(titleWrap, addItemBtn);
    section.appendChild(header);

    const cardsWrap = document.createElement('div');
    cardsWrap.className = 'body-array-cards';

    items.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'body-array-card';

      const cardHead = document.createElement('div');
      cardHead.className = 'body-array-card-head';

      const itemTitle = document.createElement('span');
      itemTitle.className = 'body-array-item-title';
      itemTitle.textContent = `Item #${idx + 1}`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-small btn-secondary';
      removeBtn.textContent = 'Hapus';
      removeBtn.addEventListener('click', () => {
        items.splice(idx, 1);
        syncBodyFromData();
        renderBodyForm();
      });

      cardHead.append(itemTitle, removeBtn);
      card.appendChild(cardHead);

      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const innerGrid = document.createElement('div');
        innerGrid.className = 'body-fields-grid';
        for (const [subKey, subVal] of Object.entries(item)) {
          innerGrid.appendChild(
            renderFieldBlock({
              key: subKey,
              value: subVal,
              prefix: `${key}-${idx}`,
              onChange: (nextVal) => {
                item[subKey] = nextVal;
                syncBodyFromData();
              },
            })
          );
        }
        card.appendChild(innerGrid);
      } else {
        card.appendChild(
          renderFieldBlock({
            key: `nilai_${idx + 1}`,
            value: item,
            prefix: `${key}-${idx}`,
            onChange: (nextVal) => {
              items[idx] = nextVal;
              syncBodyFromData();
            },
          })
        );
      }

      cardsWrap.appendChild(card);
    });

    section.appendChild(cardsWrap);
    return section;
  }

  function renderFormDataFields() {
    els.addBodyFieldBtn.hidden = true;
    const grid = document.createElement('div');
    grid.className = 'body-fields-grid';

    for (const field of state.formDataFields) {
      const wrap = document.createElement('div');
      wrap.className = 'body-field body-field-wide file-upload-card';

      const head = document.createElement('div');
      head.className = 'body-field-head';

      const fieldId = `body-field-formdata-${field.key}`;
      const label = document.createElement('label');
      label.className = 'body-field-label';
      label.htmlFor = fieldId;
      label.textContent = field.key;

      const tag = document.createElement('span');
      tag.className = 'type-tag';
      tag.textContent = field.type === 'file' ? 'file (multipart/form-data)' : 'text';

      head.append(label, tag);
      wrap.appendChild(head);

      if (field.description) {
        const desc = document.createElement('p');
        desc.className = 'helper-text';
        desc.textContent = field.description;
        wrap.appendChild(desc);
      }

      if (field.type === 'file') {
        const input = document.createElement('input');
        input.id = fieldId;
        input.type = 'file';
        input.accept = field.accept || 'image/jpeg,image/png,image/webp';
        input.className = 'file-input';

        input.addEventListener('change', () => {
          const chosen = input.files?.[0] || null;
          field.file = chosen;
          field.previewDataUrl = '';
          renderCodeSnippet();

          if (!chosen) {
            renderBodyForm();
            return;
          }

          if (!String(chosen.type || '').startsWith('image/')) {
            renderBodyForm();
            return;
          }

          const reader = new FileReader();
          reader.onload = () => {
            field.previewDataUrl = typeof reader.result === 'string' ? reader.result : '';
            renderBodyForm();
          };
          reader.onerror = () => {
            renderBodyForm();
          };
          reader.readAsDataURL(chosen);
        });

        wrap.appendChild(input);

        if (field.file) {
          const previewRow = document.createElement('div');
          previewRow.className = 'file-preview-row';

          if (field.previewDataUrl) {
            const img = document.createElement('img');
            img.className = 'file-preview-img';
            img.src = field.previewDataUrl;
            img.alt = `Pratinjau ${field.file.name}`;
            previewRow.appendChild(img);
          }

          const meta = document.createElement('div');
          meta.className = 'file-preview-meta';
          const nameEl = document.createElement('strong');
          nameEl.textContent = field.file.name;
          const sizeEl = document.createElement('span');
          sizeEl.className = 'metric-text';
          sizeEl.textContent = `${formatBytes(field.file.size)} (${field.file.type || 'file'})`;
          meta.append(nameEl, sizeEl);

          const clearBtn = document.createElement('button');
          clearBtn.type = 'button';
          clearBtn.className = 'btn btn-small btn-secondary';
          clearBtn.textContent = 'Hapus File';
          clearBtn.addEventListener('click', () => {
            field.file = null;
            field.previewDataUrl = '';
            renderBodyForm();
            renderCodeSnippet();
          });

          previewRow.append(meta, clearBtn);
          wrap.appendChild(previewRow);
        }
      } else {
        const input = document.createElement('input');
        input.id = fieldId;
        input.type = 'text';
        input.className = 'input';
        input.value = field.value || '';
        input.addEventListener('input', () => {
          field.value = input.value;
          renderCodeSnippet();
        });
        wrap.appendChild(input);
      }

      grid.appendChild(wrap);
    }

    els.bodyFormContainer.appendChild(grid);
  }

  function renderBodyForm() {
    els.bodyFormContainer.replaceChildren();
    if (state.bodyKind === 'formdata') {
      renderFormDataFields();
      return;
    }
    const method = els.reqMethod.value;
    const raw = els.reqBody.value.trim();

    if ((method === 'GET' || method === 'DELETE') && raw === '') {
      state.bodyData = null;
      els.addBodyFieldBtn.hidden = true;
      const p = document.createElement('p');
      p.className = 'empty-state';
      p.textContent = 'Endpoint ini tidak memerlukan request body.';
      els.bodyFormContainer.appendChild(p);
      return;
    }

    let parsed;
    if (raw === '') {
      parsed = {};
    } else {
      try {
        parsed = JSON.parse(raw);
      } catch (_err) {
        state.bodyData = null;
        els.addBodyFieldBtn.hidden = true;
        const p = document.createElement('p');
        p.className = 'empty-state';
        p.textContent = 'Format JSON belum valid. Beralih ke Raw JSON untuk memperbaikinya.';
        els.bodyFormContainer.appendChild(p);
        return;
      }
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      state.bodyData = null;
      els.addBodyFieldBtn.hidden = true;
      const p = document.createElement('p');
      p.className = 'empty-state';
      p.textContent = 'Body bukan objek JSON. Gunakan mode Raw JSON untuk mengedit.';
      els.bodyFormContainer.appendChild(p);
      return;
    }

    state.bodyData = parsed;
    els.addBodyFieldBtn.hidden = state.bodyMode !== 'form';

    const keys = Object.keys(parsed);
    if (keys.length === 0) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = 'Belum ada field di body. Klik "+ Tambah Field" untuk menambahkan.';
      els.bodyFormContainer.appendChild(p);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'body-fields-grid';

    for (const [key, val] of Object.entries(parsed)) {
      if (Array.isArray(val)) {
        grid.appendChild(renderArrayFieldSection(key, val));
      } else if (val && typeof val === 'object') {
        const p = document.createElement('p');
        p.className = 'helper-text body-field-wide';
        p.textContent = `Field objek bersarang "${key}" dapat diedit lewat mode Raw JSON.`;
        grid.appendChild(p);
      } else {
        grid.appendChild(
          renderFieldBlock({
            key,
            value: val,
            prefix: 'root',
            onChange: (nextVal) => {
              state.bodyData[key] = nextVal;
              syncBodyFromData();
            },
          })
        );
      }
    }

    els.bodyFormContainer.appendChild(grid);
  }

  function showAddBodyFieldRow() {
    if (!state.bodyData || els.bodyFormContainer.querySelector('.add-field-row')) {
      return;
    }

    const row = document.createElement('div');
    row.className = 'add-field-row';

    const keyInput = document.createElement('input');
    keyInput.type = 'text';
    keyInput.className = 'kv-input';
    keyInput.placeholder = 'nama_field';

    const typeSelect = document.createElement('select');
    typeSelect.className = 'kv-input';
    for (const t of ['string', 'number', 'boolean']) {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = t;
      typeSelect.appendChild(opt);
    }

    const valInput = document.createElement('input');
    valInput.type = 'text';
    valInput.className = 'kv-input';
    valInput.placeholder = 'nilai awal';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-small btn-primary';
    saveBtn.textContent = 'Tambah';
    saveBtn.addEventListener('click', () => {
      const key = keyInput.value.trim();
      if (!key) {
        showToast('Nama field wajib diisi');
        return;
      }
      const chosenType = typeSelect.value;
      if (chosenType === 'number') {
        state.bodyData[key] = Number(valInput.value || 0);
      } else if (chosenType === 'boolean') {
        state.bodyData[key] = valInput.value.trim().toLowerCase() === 'true';
      } else {
        state.bodyData[key] = valInput.value;
      }
      syncBodyFromData();
      renderBodyForm();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-small btn-secondary';
    cancelBtn.textContent = 'Batal';
    cancelBtn.addEventListener('click', () => row.remove());

    row.append(keyInput, typeSelect, valInput, saveBtn, cancelBtn);
    els.bodyFormContainer.prepend(row);
    keyInput.focus();
  }

  function updateBodyModeControls() {
    const isFormData = state.bodyKind === 'formdata';
    els.bodyModeBtns.forEach((btn) => {
      if (btn.dataset.bodyMode === 'raw') {
        btn.hidden = isFormData;
      } else {
        btn.hidden = false;
        btn.textContent = isFormData ? 'Form Data (Upload File)' : 'Form Field';
      }
      const active = (isFormData ? 'form' : state.bodyMode) === btn.dataset.bodyMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function setBodyMode(mode) {
    if (state.bodyKind === 'formdata') {
      mode = 'form';
    }
    if (mode === 'form' && state.bodyMode === 'raw' && !validateBodyJson()) {
      showToast('JSON tidak valid. Perbaiki dulu sebelum beralih ke Form Field.');
      return;
    }

    state.bodyMode = mode;
    updateBodyModeControls();

    const isForm = mode === 'form';
    els.bodyFormContainer.hidden = !isForm;
    els.reqBody.hidden = isForm;
    els.formatBodyBtn.hidden = isForm;

    if (isForm) {
      renderBodyForm();
    } else {
      els.addBodyFieldBtn.hidden = true;
    }
  }

  function getResolvedHeaders() {
    const out = {};
    const sharedAuth = isSharedAuthEndpoint();
    const varsForHeader = sharedAuth
      ? { ...state.variables, token: state.variables[resolveEffectiveAuthVar()] || '' }
      : state.variables;

    for (const h of state.headers) {
      if (!h.enabled || !h.key.trim()) {
        continue;
      }
      const key = h.key.trim();
      const sourceVars = key.toLowerCase() === 'authorization' ? varsForHeader : state.variables;
      out[key] = interpolate(h.value, sourceVars);
    }
    return out;
  }

  function renderCodeSnippet() {
    const method = els.reqMethod.value;
    const url = interpolate(els.reqUrl.value, state.variables);
    const headers = getResolvedHeaders();

    if (state.bodyKind === 'formdata') {
      const fdHeaders = { ...headers };
      for (const k of Object.keys(fdHeaders)) {
        if (k.toLowerCase() === 'content-type') {
          delete fdHeaders[k];
        }
      }
      const appendLines = state.formDataFields.map((f) =>
        f.type === 'file'
          ? `formData.append(${JSON.stringify(f.key)}, fileInput.files[0]);`
          : `formData.append(${JSON.stringify(f.key)}, ${JSON.stringify(f.value || '')});`
      );

      if (state.codeLang === 'axios') {
        const lines = [
          'const formData = new FormData();',
          ...appendLines,
          '',
          'const response = await axios({',
          `  method: '${method.toLowerCase()}',`,
          `  url: ${JSON.stringify(url)},`,
        ];
        if (Object.keys(fdHeaders).length > 0) {
          lines.push(`  headers: ${JSON.stringify(fdHeaders, null, 2).replace(/\n/g, '\n  ')},`);
        }
        lines.push('  data: formData,', '});', 'console.log(response.data);');
        els.codeSnippet.textContent = lines.join('\n');
        return;
      }

      if (state.codeLang === 'fetch') {
        const opts = { method };
        if (Object.keys(fdHeaders).length > 0) {
          opts.headers = fdHeaders;
        }
        const optsJson = JSON.stringify(opts, null, 2).replace(/\}\s*$/, ',\n  body: formData,\n}');
        els.codeSnippet.textContent = [
          'const formData = new FormData();',
          ...appendLines,
          '',
          `const res = await fetch(${JSON.stringify(url)}, ${optsJson});`,
          'const payload = await res.json();',
          'console.log(payload);',
        ].join('\n');
        return;
      }

      const parts = [`curl -X ${method} ${JSON.stringify(url)}`];
      for (const [k, v] of Object.entries(fdHeaders)) {
        parts.push(`  -H ${JSON.stringify(`${k}: ${v}`)}`);
      }
      for (const f of state.formDataFields) {
        parts.push(
          f.type === 'file'
            ? `  -F ${JSON.stringify(`${f.key}=@/path/to/foto.jpg`)}`
            : `  -F ${JSON.stringify(`${f.key}=${f.value || ''}`)}`
        );
      }
      els.codeSnippet.textContent = parts.join(' \\\n');
      return;
    }

    const rawBody = els.reqBody.value.trim();
    const hasBody = method !== 'GET' && method !== 'HEAD' && rawBody !== '';

    if (state.codeLang === 'axios') {
      const lines = ['const response = await axios({', `  method: '${method.toLowerCase()}',`, `  url: ${JSON.stringify(url)},`];
      if (Object.keys(headers).length > 0) {
        lines.push(`  headers: ${JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ')},`);
      }
      if (hasBody) {
        try {
          const parsed = JSON.parse(rawBody);
          lines.push(`  data: ${JSON.stringify(parsed, null, 2).replace(/\n/g, '\n  ')},`);
        } catch (_err) {
          lines.push(`  data: ${JSON.stringify(rawBody)},`);
        }
      }
      lines.push('});', 'console.log(response.data);');
      els.codeSnippet.textContent = lines.join('\n');
      return;
    }

    if (state.codeLang === 'fetch') {
      const opts = { method };
      if (Object.keys(headers).length > 0) {
        opts.headers = headers;
      }
      if (hasBody) {
        opts.body = rawBody;
      }
      els.codeSnippet.textContent = [
        `const res = await fetch(${JSON.stringify(url)}, ${JSON.stringify(opts, null, 2)});`,
        'const payload = await res.json();',
        'console.log(payload);',
      ].join('\n');
      return;
    }

    const parts = [`curl -X ${method} ${JSON.stringify(url)}`];
    for (const [k, v] of Object.entries(headers)) {
      parts.push(`  -H ${JSON.stringify(`${k}: ${v}`)}`);
    }
    if (hasBody) {
      parts.push(`  -d ${JSON.stringify(rawBody)}`);
    }
    els.codeSnippet.textContent = parts.join(' \\\n');
  }

  function highlightJsonToFragment(value, indent = 0) {
    const frag = document.createDocumentFragment();
    const pad = '  '.repeat(indent);

    if (value === null) {
      const span = document.createElement('span');
      span.className = 'json-null';
      span.textContent = 'null';
      frag.appendChild(span);
      return frag;
    }

    if (typeof value === 'boolean') {
      const span = document.createElement('span');
      span.className = 'json-bool';
      span.textContent = String(value);
      frag.appendChild(span);
      return frag;
    }

    if (typeof value === 'number') {
      const span = document.createElement('span');
      span.className = 'json-num';
      span.textContent = String(value);
      frag.appendChild(span);
      return frag;
    }

    if (typeof value === 'string') {
      const span = document.createElement('span');
      span.className = 'json-str';
      span.textContent = JSON.stringify(value);
      frag.appendChild(span);
      return frag;
    }

    if (Array.isArray(value)) {
      if (value.length === 0) {
        frag.appendChild(document.createTextNode('[]'));
        return frag;
      }
      frag.appendChild(document.createTextNode('[\n'));
      value.forEach((item, idx) => {
        frag.appendChild(document.createTextNode(`${'  '.repeat(indent + 1)}`));
        frag.appendChild(highlightJsonToFragment(item, indent + 1));
        frag.appendChild(document.createTextNode(idx < value.length - 1 ? ',\n' : '\n'));
      });
      frag.appendChild(document.createTextNode(`${pad}]`));
      return frag;
    }

    const keys = Object.keys(value);
    if (keys.length === 0) {
      frag.appendChild(document.createTextNode('{}'));
      return frag;
    }
    frag.appendChild(document.createTextNode('{\n'));
    keys.forEach((k, idx) => {
      frag.appendChild(document.createTextNode(`${'  '.repeat(indent + 1)}`));
      const keySpan = document.createElement('span');
      keySpan.className = 'json-key';
      keySpan.textContent = JSON.stringify(k);
      frag.appendChild(keySpan);
      frag.appendChild(document.createTextNode(': '));
      frag.appendChild(highlightJsonToFragment(value[k], indent + 1));
      frag.appendChild(document.createTextNode(idx < keys.length - 1 ? ',\n' : '\n'));
    });
    frag.appendChild(document.createTextNode(`${pad}}`));
    return frag;
  }

  function renderResponseHeaders(headersList) {
    els.resHeadersCount.textContent = String(headersList.length);
    els.resHeadersTbody.replaceChildren();
    if (headersList.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 2;
      td.className = 'empty-cell';
      td.textContent = 'Tidak ada header.';
      tr.appendChild(td);
      els.resHeadersTbody.appendChild(tr);
      return;
    }

    for (const [k, v] of headersList) {
      const tr = document.createElement('tr');
      const tdK = document.createElement('td');
      tdK.textContent = k;
      const tdV = document.createElement('td');
      tdV.textContent = v;
      tr.append(tdK, tdV);
      els.resHeadersTbody.appendChild(tr);
    }
  }

  function loadHistory() {
    try {
      const raw = sessionStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          state.history = parsed.slice(0, 15);
        }
      }
    } catch (_err) {
      state.history = [];
    }
    renderHistory();
  }

  function pushHistory(entry) {
    state.history = [entry, ...state.history].slice(0, 15);
    try {
      sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(state.history));
    } catch (_err) {
      // Ignore storage error.
    }
    renderHistory();
  }

  function renderHistory() {
    els.historyCount.textContent = String(state.history.length);
    els.resHistory.replaceChildren();

    if (state.history.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty-cell';
      li.textContent = 'Belum ada riwayat request.';
      els.resHistory.appendChild(li);
      return;
    }

    for (const item of state.history) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-item-btn';

      const methodBadge = document.createElement('span');
      methodBadge.className = `method-badge method-${item.method}`;
      methodBadge.textContent = item.method;

      const pathSpan = document.createElement('span');
      pathSpan.className = 'history-path';
      pathSpan.textContent = item.rawUrl;

      const statusSpan = document.createElement('span');
      statusSpan.className = `status-pill ${item.status >= 200 && item.status < 300 ? 'status-ok' : item.status >= 500 || item.status === 0 ? 'status-err' : 'status-warn'}`;
      statusSpan.textContent = item.status === 0 ? 'ERR' : String(item.status);

      const timeSpan = document.createElement('span');
      timeSpan.className = 'metric-text';
      timeSpan.textContent = `${item.durationMs} ms`;

      btn.append(methodBadge, pathSpan, statusSpan, timeSpan);
      btn.addEventListener('click', () => {
        state.bodyKind = item.bodyKind || 'json';
        state.formDataFields = [];
        els.reqMethod.value = item.method;
        els.reqUrl.value = item.rawUrl;
        els.reqBody.value = item.body || '';
        state.headers = (item.headers || []).map((h) => ({ ...h }));
        state.params = parseQueryToParams(item.rawUrl);
        updateBodyModeControls();
        renderKvTable(els.paramsTbody, state.params, els.paramsCount, syncUrlFromParams);
        renderKvTable(els.headersTbody, state.headers, els.headersCount, renderCodeSnippet);
        renderBodyForm();
        updateResolvedPreview();
        renderCodeSnippet();
      });

      li.appendChild(btn);
      els.resHistory.appendChild(li);
    }
  }

  function selectEndpoint(endpoint) {
    state.activeId = endpoint.id;
    els.activeEndpointName.textContent = endpoint.name;
    els.activeFolderName.textContent = endpoint.folder;
    els.activeRoleBadge.textContent = endpoint.role;
    els.activeRoleBadge.className = `role-badge role-${endpoint.role.toLowerCase()}`;

    els.reqMethod.value = endpoint.method;
    els.reqUrl.value = endpoint.rawUrl;
    els.reqBody.value = endpoint.rawBody || '';
    state.bodyKind = endpoint.bodyKind || 'json';
    state.formDataFields = (endpoint.formData || []).map((f) => ({
      ...f,
      file: null,
      previewDataUrl: '',
    }));

    state.params = parseQueryToParams(endpoint.rawUrl);
    state.headers = endpoint.headers.map((h) => ({ ...h, enabled: true }));

    renderKvTable(els.paramsTbody, state.params, els.paramsCount, syncUrlFromParams);
    renderKvTable(els.headersTbody, state.headers, els.headersCount, renderCodeSnippet);
    validateBodyJson();
    if (state.bodyKind === 'formdata') {
      setBodyMode('form');
    } else {
      updateBodyModeControls();
      renderBodyForm();
    }
    updateResolvedPreview();
    renderCodeSnippet();

    if (endpoint.rawBody || state.bodyKind === 'formdata') {
      setReqTab('body');
    } else if (state.params.length > 0) {
      setReqTab('params');
    }

    renderSidebar();
    closeDrawer();
  }

  function renderSidebar() {
    if (!state.collection) {
      return;
    }

    const q = state.searchQuery.trim().toLowerCase();
    els.collectionTree.replaceChildren();
    let visibleCount = 0;

    for (const folder of state.collection.item || []) {
      const items = (folder.item || []).map((it, idx) =>
        state.endpoints.find((ep) => ep.folder === folder.name && ep.folderIndex === idx)
      ).filter((ep) => {
        if (!ep) {
          return false;
        }
        if (
          state.roleFilter !== 'all' &&
          ep.role !== state.roleFilter &&
          !(ep.role === 'Auth' && (state.roleFilter === 'Customer' || state.roleFilter === 'Admin'))
        ) {
          return false;
        }
        if (!q) {
          return true;
        }
        return (
          ep.name.toLowerCase().includes(q) ||
          ep.method.toLowerCase().includes(q) ||
          ep.rawUrl.toLowerCase().includes(q) ||
          folder.name.toLowerCase().includes(q)
        );
      });

      if (items.length === 0) {
        continue;
      }

      visibleCount += items.length;

      const group = document.createElement('div');
      group.className = 'folder-group';

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'folder-toggle';
      toggle.setAttribute('aria-expanded', 'true');

      const titleSpan = document.createElement('span');
      titleSpan.textContent = folder.name;
      const countSpan = document.createElement('span');
      countSpan.className = 'badge-count';
      countSpan.textContent = String(items.length);
      toggle.append(titleSpan, countSpan);

      const ul = document.createElement('ul');
      ul.className = 'folder-items';

      toggle.addEventListener('click', () => {
        const expanded = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', String(!expanded));
        ul.hidden = expanded;
      });

      for (const ep of items) {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `endpoint-btn${ep.id === state.activeId ? ' is-active' : ''}`;

        const badge = document.createElement('span');
        badge.className = `method-badge method-${ep.method}`;
        badge.textContent = ep.method;

        const label = document.createElement('span');
        label.className = 'endpoint-label';
        label.textContent = ep.name;

        btn.append(badge, label);
        btn.addEventListener('click', () => selectEndpoint(ep));
        li.appendChild(btn);
        ul.appendChild(li);
      }

      group.append(toggle, ul);
      els.collectionTree.appendChild(group);
    }

    if (visibleCount === 0) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = 'Tidak ada endpoint yang cocok dengan filter.';
      els.collectionTree.appendChild(p);
    }
  }

  function setReqTab(tabName) {
    state.reqTab = tabName;
    els.reqTabBtns.forEach((btn) => {
      const active = btn.dataset.reqTab === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    for (const id of ['params', 'headers', 'body', 'code']) {
      document.getElementById(`req-panel-${id}`).hidden = id !== tabName;
    }
    if (tabName === 'code') {
      markGuideStepDone(4);
    }
  }

  function setResTab(tabName) {
    state.resTab = tabName;
    els.resTabBtns.forEach((btn) => {
      const active = btn.dataset.resTab === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    for (const id of ['body', 'headers', 'history']) {
      document.getElementById(`res-panel-${id}`).hidden = id !== tabName;
    }
  }

  function openVarsModal(focusKey = null) {
    els.varsFields.replaceChildren();
    for (const key of Object.keys(state.variables)) {
      const row = document.createElement('div');
      row.className = 'var-row';

      const label = document.createElement('label');
      label.className = 'var-label';
      label.htmlFor = `var-input-${key}`;
      label.textContent = key;

      const input = document.createElement('input');
      input.id = `var-input-${key}`;
      input.name = key;
      input.type = 'text';
      input.className = 'input';
      input.value = state.variables[key] ?? '';

      row.append(label, input);
      els.varsFields.appendChild(row);
    }

    els.varsModal.hidden = false;
    if (focusKey) {
      const targetInput = document.getElementById(`var-input-${focusKey}`);
      if (targetInput) {
        targetInput.focus();
      }
    }
  }

  function closeVarsModal() {
    els.varsModal.hidden = true;
  }

  function openDrawer() {
    els.sidebar.classList.add('is-open');
    els.drawerBackdrop.hidden = false;
    els.sidebarToggle.setAttribute('aria-expanded', 'true');
  }

  function closeDrawer() {
    els.sidebar.classList.remove('is-open');
    els.drawerBackdrop.hidden = true;
    els.sidebarToggle.setAttribute('aria-expanded', 'false');
  }

  function maybeCaptureAuthToken(url, parsedJson) {
    if (!parsedJson || typeof parsedJson !== 'object') {
      return;
    }
    const token = parsedJson?.data?.token;
    if (!token || (!url.includes('/auth/login') && !url.includes('/auth/register'))) {
      return;
    }
    const role = parsedJson?.data?.user?.role;
    if (role === 'admin') {
      state.variables.admin_token = token;
      state.lastAuthVar = 'admin_token';
      try {
        localStorage.setItem(LAST_AUTH_VAR_KEY, 'admin_token');
      } catch (_err) {
        // Ignore storage failure.
      }
      persistVariables();
      markGuideStepDone(1);
      showToast('Admin token otomatis disimpan ke {{admin_token}}');
    } else {
      state.variables.token = token;
      state.lastAuthVar = 'token';
      try {
        localStorage.setItem(LAST_AUTH_VAR_KEY, 'token');
      } catch (_err) {
        // Ignore storage failure.
      }
      persistVariables();
      markGuideStepDone(1);
      showToast('Customer token otomatis disimpan ke {{token}}');
    }
  }

  async function sendRequest() {
    if (!validateBodyJson()) {
      setReqTab('body');
      showToast('Perbaiki format JSON body terlebih dahulu.');
      return;
    }

    if (state.bodyKind === 'formdata') {
      const hasFileField = state.formDataFields.some((f) => f.type === 'file');
      const hasSelectedFile = state.formDataFields.some((f) => f.type === 'file' && f.file);
      if (hasFileField && !hasSelectedFile) {
        setReqTab('body');
        showToast('Pilih file foto terlebih dahulu sebelum menekan Send.');
        return;
      }
    }

    if (state.abortController) {
      state.abortController.abort();
    }

    const method = els.reqMethod.value;
    const rawUrl = els.reqUrl.value.trim();
    const resolvedUrl = interpolate(rawUrl, state.variables);
    const headers = getResolvedHeaders();
    const rawBody = els.reqBody.value;

    const controller = new AbortController();
    state.abortController = controller;
    els.sendBtn.disabled = true;
    els.cancelBtn.hidden = false;
    els.resStatus.className = 'status-pill status-idle';
    els.resStatus.textContent = 'Mengirim...';
    els.downloadCsvBtn.hidden = true;

    const start = performance.now();

    try {
      const fetchOptions = {
        method,
        headers,
        signal: controller.signal,
      };
      if (state.bodyKind === 'formdata') {
        for (const k of Object.keys(headers)) {
          if (k.toLowerCase() === 'content-type') {
            delete headers[k];
          }
        }
        const fd = new FormData();
        for (const field of state.formDataFields) {
          if (field.type === 'file') {
            if (field.file) {
              fd.append(field.key, field.file);
            }
          } else {
            fd.append(field.key, field.value || '');
          }
        }
        fetchOptions.body = fd;
      } else if (method !== 'GET' && method !== 'HEAD' && rawBody.trim() !== '') {
        fetchOptions.body = rawBody;
      }

      const response = await fetch(resolvedUrl, fetchOptions);
      const durationMs = Math.round(performance.now() - start);
      const rawText = await response.text();
      const byteSize = new TextEncoder().encode(rawText).length;

      els.resStatus.textContent = `${response.status} ${response.statusText}`.trim();
      els.resStatus.className = `status-pill ${response.status >= 200 && response.status < 300 ? 'status-ok' : response.status >= 500 ? 'status-err' : 'status-warn'}`;
      els.resTime.textContent = `${durationMs} ms`;
      els.resSize.textContent = formatBytes(byteSize);

      const respHeaders = [...response.headers.entries()];
      renderResponseHeaders(respHeaders);

      const contentType = response.headers.get('content-type') || '';
      els.resEmpty.hidden = true;
      els.resBody.hidden = false;
      els.resBody.replaceChildren();

      if (contentType.includes('text/csv')) {
        state.lastResponseText = rawText;
        state.lastCsvText = rawText;
        const disp = response.headers.get('content-disposition') || '';
        const match = disp.match(/filename="?([^";]+)"?/i);
        state.lastCsvFilename = match ? match[1] : 'orders-export.csv';
        els.downloadCsvBtn.hidden = false;
        els.resBody.textContent = rawText;
      } else {
        try {
          const parsed = JSON.parse(rawText);
          state.lastResponseText = JSON.stringify(parsed, null, 2);
          els.resBody.appendChild(highlightJsonToFragment(parsed));
          if (response.ok) {
            maybeCaptureAuthToken(resolvedUrl, parsed);
          }
        } catch (_err) {
          state.lastResponseText = rawText;
          els.resBody.textContent = rawText || '(Respons kosong)';
        }
      }

      if (response.ok) {
        if (resolvedUrl.endsWith('/health')) {
          markGuideStepDone(0);
        } else {
          markGuideStepDone(3);
        }
      } else if (
        response.status === 401 &&
        !isSharedAuthEndpoint() &&
        !String(state.variables.token || '').trim() &&
        String(state.variables.admin_token || '').trim() &&
        state.headers.some((h) => h.enabled && String(h.value || '').includes('{{token}}'))
      ) {
        showToast('Endpoint ini khusus Customer. Login sebagai customer untuk mengisi {{token}}.');
      }

      pushHistory({
        method,
        rawUrl,
        bodyKind: state.bodyKind,
        body: rawBody,
        headers: state.headers.map((h) => ({ ...h })),
        status: response.status,
        durationMs,
      });
    } catch (err) {
      const durationMs = Math.round(performance.now() - start);
      els.resStatus.className = 'status-pill status-err';
      els.resStatus.textContent = err.name === 'AbortError' ? 'Dibatalkan' : 'Network Error';
      els.resTime.textContent = `${durationMs} ms`;
      els.resSize.textContent = '0 B';
      els.resEmpty.hidden = true;
      els.resBody.hidden = false;
      const msg =
        err.name === 'AbortError'
          ? 'Request dibatalkan oleh pengguna.'
          : `Gagal menghubungi server: ${err.message}`;
      state.lastResponseText = msg;
      els.resBody.textContent = msg;
      renderResponseHeaders([]);

      if (err.name !== 'AbortError') {
        pushHistory({
          method,
          rawUrl,
          bodyKind: state.bodyKind,
          body: rawBody,
          headers: state.headers.map((h) => ({ ...h })),
          status: 0,
          durationMs,
        });
      }
    } finally {
      state.abortController = null;
      els.sendBtn.disabled = false;
      els.cancelBtn.hidden = true;
    }
  }

  function flattenEndpoints(collection) {
    const list = [];
    for (const folder of collection.item || []) {
      (folder.item || []).forEach((item, folderIndex) => {
        const req = item.request || {};
        const rawUrl = typeof req.url === 'string' ? req.url : req.url?.raw || '';
        const headers = (req.header || []).map((h) => ({
          enabled: true,
          key: h.key || '',
          value: h.value || '',
        }));
        const bodyKind = req.body?.mode === 'formdata' ? 'formdata' : 'json';
        const formData = Array.isArray(req.body?.formdata)
          ? req.body.formdata.map((entry) => ({
              key: entry.key || 'file',
              type: entry.type === 'file' ? 'file' : 'text',
              value: entry.value || '',
              accept: entry.accept || '',
              description: entry.description || '',
            }))
          : [];
        const rawBody = req.body?.raw || '';
        list.push({
          id: `${folder.name}::${folderIndex}`,
          folder: folder.name,
          folderIndex,
          name: item.name,
          method: String(req.method || 'GET').toUpperCase(),
          rawUrl,
          headers,
          bodyKind,
          formData,
          rawBody,
          role: inferRole(req),
        });
      });
    }
    return list;
  }

  function bindEvents() {
    els.themeToggle.addEventListener('click', () => {
      const next = els.html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });

    els.sidebarToggle.addEventListener('click', () => {
      if (els.sidebar.classList.contains('is-open')) {
        closeDrawer();
      } else {
        openDrawer();
      }
    });
    els.drawerBackdrop.addEventListener('click', closeDrawer);

    els.endpointSearch.addEventListener('input', () => {
      state.searchQuery = els.endpointSearch.value;
      renderSidebar();
    });

    els.roleChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        state.roleFilter = chip.dataset.roleFilter;
        els.roleChips.forEach((c) => c.classList.toggle('is-active', c === chip));
        renderSidebar();
      });
    });

    els.reqTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => setReqTab(btn.dataset.reqTab));
    });
    els.resTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => setResTab(btn.dataset.resTab));
    });

    els.codeLangBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.codeLang = btn.dataset.codeLang;
        els.codeLangBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderCodeSnippet();
      });
    });

    els.reqMethod.addEventListener('change', () => {
      validateBodyJson();
      renderBodyForm();
      renderCodeSnippet();
    });

    els.reqUrl.addEventListener('input', () => {
      state.params = parseQueryToParams(els.reqUrl.value);
      renderKvTable(els.paramsTbody, state.params, els.paramsCount, syncUrlFromParams);
      updateResolvedPreview();
      renderCodeSnippet();
    });

    els.bodyModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => setBodyMode(btn.dataset.bodyMode));
    });

    els.addBodyFieldBtn.addEventListener('click', showAddBodyFieldRow);

    els.reqBody.addEventListener('input', () => {
      validateBodyJson();
      renderCodeSnippet();
    });

    els.formatBodyBtn.addEventListener('click', () => {
      const raw = els.reqBody.value.trim();
      if (!raw) {
        return;
      }
      try {
        els.reqBody.value = JSON.stringify(JSON.parse(raw), null, 2);
        els.bodyError.textContent = '';
        renderBodyForm();
        renderCodeSnippet();
      } catch (err) {
        els.bodyError.textContent = `JSON tidak valid: ${err.message}`;
      }
    });

    els.addParamBtn.addEventListener('click', () => {
      state.params.push({ enabled: true, key: '', value: '' });
      renderKvTable(els.paramsTbody, state.params, els.paramsCount, syncUrlFromParams);
    });

    els.addHeaderBtn.addEventListener('click', () => {
      state.headers.push({ enabled: true, key: '', value: '' });
      renderKvTable(els.headersTbody, state.headers, els.headersCount, renderCodeSnippet);
    });

    els.requestForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendRequest();
    });

    els.cancelBtn.addEventListener('click', () => {
      if (state.abortController) {
        state.abortController.abort();
      }
    });

    els.copyCodeBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(els.codeSnippet.textContent || '');
      markGuideStepDone(4);
      showToast('Snippet kode disalin ke clipboard');
    });

    els.copyResBtn.addEventListener('click', async () => {
      if (!state.lastResponseText) {
        showToast('Belum ada response untuk disalin');
        return;
      }
      await navigator.clipboard.writeText(state.lastResponseText);
      showToast('Response disalin ke clipboard');
    });

    els.downloadCsvBtn.addEventListener('click', () => {
      if (!state.lastCsvText) {
        return;
      }
      const blob = new Blob([state.lastCsvText], { type: 'text/csv;charset=utf-8' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = state.lastCsvFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
    });

    els.clearHistoryBtn.addEventListener('click', () => {
      state.history = [];
      try {
        sessionStorage.removeItem(HISTORY_STORAGE_KEY);
      } catch (_err) {
        // Ignore storage error.
      }
      renderHistory();
    });

    els.openGuideBtn.addEventListener('click', () => openTutorialModal(0));
    els.openGuideModalBtn.addEventListener('click', () => openTutorialModal(state.tutorialStepIndex));
    els.toggleGuideBtn.addEventListener('click', () => {
      state.guideCollapsed = !state.guideCollapsed;
      applyGuideCollapsed();
      persistGuideState();
    });
    els.guideStepBtns.forEach((btn) => {
      btn.addEventListener('click', () => openTutorialModal(Number(btn.dataset.stepIndex)));
    });
    els.closeTutorialBtn.addEventListener('click', closeTutorialModal);
    els.tutorialModal.addEventListener('click', (e) => {
      if (e.target === els.tutorialModal) {
        closeTutorialModal();
      }
    });
    els.tutorialPrevBtn.addEventListener('click', () => {
      if (state.tutorialStepIndex > 0) {
        state.tutorialStepIndex -= 1;
        renderTutorialModal();
      }
    });
    els.tutorialNextBtn.addEventListener('click', () => {
      if (state.tutorialStepIndex < TUTORIAL_STEPS.length - 1) {
        state.tutorialStepIndex += 1;
        renderTutorialModal();
      } else {
        closeTutorialModal();
      }
    });
    els.tutorialActionBtn.addEventListener('click', runTutorialAction);

    els.openVarsBtn.addEventListener('click', () => openVarsModal());
    els.customerPill.addEventListener('click', () => openVarsModal('token'));
    els.adminPill.addEventListener('click', () => openVarsModal('admin_token'));
    els.closeVarsBtn.addEventListener('click', closeVarsModal);
    els.cancelVarsBtn.addEventListener('click', closeVarsModal);

    els.varsModal.addEventListener('click', (e) => {
      if (e.target === els.varsModal) {
        closeVarsModal();
      }
    });

    els.varsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const formData = new FormData(els.varsForm);
      for (const key of Object.keys(state.variables)) {
        state.variables[key] = String(formData.get(key) ?? '').trim();
      }
      const hasCustomer = Boolean(state.variables.token);
      const hasAdmin = Boolean(state.variables.admin_token);
      if (hasAdmin && !hasCustomer) {
        state.lastAuthVar = 'admin_token';
      } else if (hasCustomer && !hasAdmin) {
        state.lastAuthVar = 'token';
      }
      try {
        localStorage.setItem(LAST_AUTH_VAR_KEY, state.lastAuthVar);
      } catch (_err) {
        // Ignore storage failure.
      }
      persistVariables();
      markGuideStepDone(2);
      if (state.variables.token || state.variables.admin_token) {
        markGuideStepDone(1);
      }
      closeVarsModal();
      showToast('Variables & Auth berhasil disimpan');
    });

    els.clearTokensBtn.addEventListener('click', () => {
      state.variables.token = '';
      state.variables.admin_token = '';
      persistVariables();
      openVarsModal();
      showToast('Customer dan Admin token dihapus');
    });

    els.resetVarsBtn.addEventListener('click', () => {
      state.variables = { ...state.defaultVariables };
      persistVariables();
      openVarsModal();
      showToast('Variables dikembalikan ke default');
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (els.varsModal.hidden && els.tutorialModal.hidden) {
          e.preventDefault();
          sendRequest();
        }
      }
      if (e.key === 'Escape') {
        if (!els.tutorialModal.hidden) {
          closeTutorialModal();
        } else if (!els.varsModal.hidden) {
          closeVarsModal();
        } else if (els.sidebar.classList.contains('is-open')) {
          closeDrawer();
        }
      }
    });
  }

  async function init() {
    initTheme();
    bindEvents();
    loadHistory();
    loadGuideState();

    try {
      const res = await fetch('/docs/collection.json');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const collection = await res.json();
      state.collection = collection;
      state.endpoints = flattenEndpoints(collection);
      els.endpointCount.textContent = `${state.endpoints.length} endpoints`;

      loadStoredVariables(collection.variable);
      if (state.variables.token || state.variables.admin_token) {
        markGuideStepDone(1);
      }
      updateTokenPills();
      renderSidebar();

      if (state.endpoints.length > 0) {
        selectEndpoint(state.endpoints[0]);
      }
    } catch (err) {
      els.collectionTree.textContent = `Gagal memuat koleksi API: ${err.message}`;
    }
  }

  init();
})();
