(() => {
  const VARS_STORAGE_KEY = 'mp_api_vars_v1';
  const THEME_STORAGE_KEY = 'mp_api_theme_v1';
  const HISTORY_STORAGE_KEY = 'mp_api_history_v1';

  const state = {
    collection: null,
    endpoints: [],
    activeId: null,
    roleFilter: 'all',
    searchQuery: '',
    reqTab: 'params',
    resTab: 'body',
    codeLang: 'axios',
    variables: {},
    defaultVariables: {},
    params: [],
    headers: [],
    history: [],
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

  function getResolvedHeaders() {
    const out = {};
    for (const h of state.headers) {
      if (!h.enabled || !h.key.trim()) {
        continue;
      }
      out[h.key.trim()] = interpolate(h.value, state.variables);
    }
    return out;
  }

  function renderCodeSnippet() {
    const method = els.reqMethod.value;
    const url = interpolate(els.reqUrl.value, state.variables);
    const headers = getResolvedHeaders();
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
        els.reqMethod.value = item.method;
        els.reqUrl.value = item.rawUrl;
        els.reqBody.value = item.body || '';
        state.headers = (item.headers || []).map((h) => ({ ...h }));
        state.params = parseQueryToParams(item.rawUrl);
        renderKvTable(els.paramsTbody, state.params, els.paramsCount, syncUrlFromParams);
        renderKvTable(els.headersTbody, state.headers, els.headersCount, renderCodeSnippet);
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

    state.params = parseQueryToParams(endpoint.rawUrl);
    state.headers = endpoint.headers.map((h) => ({ ...h, enabled: true }));

    renderKvTable(els.paramsTbody, state.params, els.paramsCount, syncUrlFromParams);
    renderKvTable(els.headersTbody, state.headers, els.headersCount, renderCodeSnippet);
    validateBodyJson();
    updateResolvedPreview();
    renderCodeSnippet();

    if (endpoint.rawBody) {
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
        if (state.roleFilter !== 'all' && ep.role !== state.roleFilter) {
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
      persistVariables();
      showToast('Admin token otomatis disimpan ke {{admin_token}}');
    } else {
      state.variables.token = token;
      persistVariables();
      showToast('Customer token otomatis disimpan ke {{token}}');
    }
  }

  async function sendRequest() {
    if (!validateBodyJson()) {
      setReqTab('body');
      showToast('Perbaiki format JSON body terlebih dahulu.');
      return;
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
      if (method !== 'GET' && method !== 'HEAD' && rawBody.trim() !== '') {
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

      pushHistory({
        method,
        rawUrl,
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
        const rawBody = req.body?.raw || '';
        list.push({
          id: `${folder.name}::${folderIndex}`,
          folder: folder.name,
          folderIndex,
          name: item.name,
          method: String(req.method || 'GET').toUpperCase(),
          rawUrl,
          headers,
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
      renderCodeSnippet();
    });

    els.reqUrl.addEventListener('input', () => {
      state.params = parseQueryToParams(els.reqUrl.value);
      renderKvTable(els.paramsTbody, state.params, els.paramsCount, syncUrlFromParams);
      updateResolvedPreview();
      renderCodeSnippet();
    });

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
      persistVariables();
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
        if (els.varsModal.hidden) {
          e.preventDefault();
          sendRequest();
        }
      }
      if (e.key === 'Escape') {
        if (!els.varsModal.hidden) {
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
