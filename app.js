'use strict';

/* ══════════════════════════════════════════════════════════════════════
   CONFIG
   ══════════════════════════════════════════════════════════════════════ */
const CONFIG = {
  // ✅ Use the new personal Gmail deployment URL
  webAppUrl: 'https://script.google.com/macros/s/AKfycbygAyKnx_UQLcumSsiZoyBCqEQu5cPDJSoCTcnUZW03_u1-RbXvyUT8H_kqd1tPsvqm/exec',
  bridgeTimeoutMs: 45000
};

/* ══════════════════════════════════════════════════════════════════════
   STATE
   ══════════════════════════════════════════════════════════════════════ */
const S = {
  tasks: [], goals: [], projects: [], habits: [], notes: [], reviews: [], events: [],
  clients: [], leads: [], invoices: [], expenses: [],
  diary: null, habitChecks: [], pending: new Map(), calendar: null,
  bridgeReady: false, workspace: 'all',
  business: null
};

const $ = id => document.getElementById(id);
const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};

const TITLES = {
  dashboard:    'Your day, in focus.',
  calendar:     'Plan your time. Protect your priorities.',
  diary:        'Make today meaningful.',
  tasks:        'Move the important things forward.',
  projects:     'Turn plans into progress.',
  goals:        'Give your year direction.',
  personal:     'Your personal life.',
  professional: 'Your professional life.',
  habits:       'Small actions, repeated.',
  notes:        'Capture your thinking.',
  documents:    'Your documents, in one place.',
  reviews:      'Reflect and reset.',
  settings:     'Make the system work for you.',
  lifecompass:  'Align your habits, purpose and daily actions.',
  clients:      'Your customers, in one place.',
  leads:        'Turn conversations into customers.',
  invoices:     'Get paid for your work.',
  expenses:     'Know where your money goes.'
};

const money = n => '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/* ══════════════════════════════════════════════════════════════════════
   INIT
   ══════════════════════════════════════════════════════════════════════ */
function init() {
  const d = new Date();
  $('dateLine').textContent = d.toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
  }).toUpperCase();
  $('heroDate').textContent = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  $('heroDay').textContent  = d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric' });
  $('diaryDate').value  = today();
  $('habitDate').value  = today();
  $('lifeLogDate').value = today();

  /* Wire UI */
  document.querySelectorAll('.nav').forEach(b =>
    b.addEventListener('click', () => openView(b.dataset.view)));
  document.querySelectorAll('[data-open]').forEach(b =>
    b.addEventListener('click', () => openView(b.dataset.open)));
  document.querySelectorAll('[data-create]').forEach(b =>
    b.addEventListener('click', () => openModal(b.dataset.create, b.dataset.workspace)));
  $('quickAdd').addEventListener('click', () => openModal('task'));
  $('globalSearch').addEventListener('input', debounceSearch);
  $('workspace').addEventListener('change', e => { S.workspace = e.target.value; renderDashboard(); });
  $('saveDiary').addEventListener('click', saveDiary);
  $('diaryDate').addEventListener('change', loadDiary);
  $('habitDate').addEventListener('change', loadHabits);
  ['taskStatusFilter','taskWsFilter','taskPriorityFilter'].forEach(id =>
    $(id).addEventListener('change', renderTasks));
  $('modalClose').addEventListener('click', () => $('modal').close());
  $('modalCancel').addEventListener('click', () => $('modal').close());
  $('modalForm').addEventListener('submit', saveModal);
  $('taskRows').addEventListener('change', e => {
    if (e.target.matches('[data-done]')) updateTask(e.target.dataset.done, e.target.checked);
  });
  $('habitRows').addEventListener('change', e => {
    if (e.target.matches('[data-habit]')) markHabit(e.target.dataset.habit, e.target.checked);
  });
  $('syncCalendar').addEventListener('click', syncCalendar);
  $('refreshDrive').addEventListener('click', loadDrive);
  $('uploadDrive').addEventListener('click', () => $('driveFile').click());
  $('driveFile').addEventListener('change', uploadFile);
  $('makeWeekly').addEventListener('click', () => generateReport('weekly'));
  $('makeMonthly').addEventListener('click', () => generateReport('monthly'));
  $('exportJson').addEventListener('click', exportJson);
  $('exportCsv').addEventListener('click', exportCsv);
  $('backupNow').addEventListener('click', backupNow);
  $('installTriggers').addEventListener('click', installTriggers);
  $('lifeLogForm').addEventListener('submit', saveLifeLog);
  $('generateAiPlan').addEventListener('click', generateAiPlan);

  /* Connection */
  if (!CONFIG.webAppUrl.startsWith('https://') || !CONFIG.webAppUrl.includes('/exec')) {
    setStatus(false, 'Apps Script URL not configured');
    showConnectionHelp('Paste your deployed Web App URL into CONFIG.webAppUrl in app.js, then republish.');
    renderAll(); return;
  }

  const frame = document.createElement('iframe');
  frame.id = 'gasBridge';
  frame.src = CONFIG.webAppUrl;
  frame.title = 'Secure Google Apps Script connection';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:absolute;width:1px;height:1px;left:-10000px;top:-10000px;border:0;';
  document.body.appendChild(frame);

  window.addEventListener('message', event => {
    const f = $('gasBridge');
    if (!f || event.source !== f.contentWindow) return;
    const m = event.data;
    if (m && m.source === 'raveone-planner-bridge-v4' && m.event === 'ready') {
      console.log('Bridge reported origin:', m.origin);
    }
  });

  frame.addEventListener('load', async () => {
    try {
      const ping = await api('ping', {}, 20000);
      if (ping && ping.spreadsheetReady === false) {
        S.bridgeReady = false;
        setStatus(false, 'Bridge connected — database not set up');
        showConnectionHelp(
          'The bridge is responding, but the database is not initialised. ' +
          'Run setupDatabase() once from the Apps Script editor, then refresh.' +
          (ping.spreadsheetError ? ' (' + ping.spreadsheetError + ')' : '')
        );
        renderAll();
        return;
      }
      S.bridgeReady = true;
      await loadAll();
    } catch (error) {
      S.bridgeReady = false;
      setStatus(false, 'Google connection needs attention');
      showConnectionHelp(diagnoseConnectionError(error));
    }
  });

  frame.addEventListener('error', () => {
    setStatus(false, 'Could not load Apps Script');
    showConnectionHelp(
      'Check the Web App URL and deployment access. ' +
      'Deployment "Who has access" must be "Anyone" for the iframe bridge to work.'
    );
  });
}

/* ══════════════════════════════════════════════════════════════════════
   STATUS + HELPERS
   ══════════════════════════════════════════════════════════════════════ */
function setStatus(online, message) {
  $('statusDot').classList.toggle('online', !!online);
  $('connectionStatus').textContent = message;
  $('appMessage').textContent = message;
}

function showConnectionHelp(message) {
  const url = CONFIG.webAppUrl;
  const link = (url.startsWith('https://') && url.includes('/exec'))
    ? ` <a href="${escapeHtml(url)}" target="_blank" rel="noopener">Open Apps Script Web App</a> to confirm it loads without a Google sign-in.`
    : '';
  $('appMessage').innerHTML = `${escapeHtml(message)}${link}`;
}

function diagnoseConnectionError(error) {
  const message = String((error && error.message) || error || 'Unknown connection error');
  const lower = message.toLowerCase();
  if (lower.includes('origin mismatch')) {
    return message + ' Fix: update ALLOWED_ORIGINS in Bridge.html to match this page\'s origin (DevTools Console → location.origin).';
  }
  if (lower.includes('timed out') || lower.includes('did not respond')) {
    return 'No response from the Apps Script bridge. Most common cause: "Who has access" is not "Anyone". ' +
           'Deploy → Manage deployments → Edit → Who has access = "Anyone" → Deploy. ' +
           'Then open the /exec URL in a new tab to confirm the bridge page loads without a login prompt.';
  }
  return message + ' Check deployment URL, spreadsheet setup, and Google account permissions.';
}

/* ══════════════════════════════════════════════════════════════════════
   API BRIDGE
   ══════════════════════════════════════════════════════════════════════ */
function api(action, payload = {}, timeoutMs = CONFIG.bridgeTimeoutMs) {
  return new Promise((resolve, reject) => {
    const frame = $('gasBridge');
    if (!frame || !frame.contentWindow) {
      reject(new Error('Bridge iframe not loaded.'));
      return;
    }
    const id = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'rpo-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    const timer = setTimeout(() => {
      S.pending.delete(id);
      reject(new Error(`Apps Script did not respond within ${Math.round(timeoutMs / 1000)} seconds.`));
    }, timeoutMs);
    S.pending.set(id, { resolve, reject, timer });
    try {
      frame.contentWindow.postMessage({ source: 'raveone-planner-v4', id, action, payload }, '*');
    } catch (error) {
      clearTimeout(timer);
      S.pending.delete(id);
      reject(error);
    }
  });
}

window.addEventListener('message', event => {
  const frame = $('gasBridge');
  if (!frame || event.source !== frame.contentWindow) return;
  const message = event.data;
  if (!message || message.source !== 'raveone-planner-bridge-v4') return;
  const pending = S.pending.get(message.id);
  if (!pending) return;
  clearTimeout(pending.timer);
  S.pending.delete(message.id);
  if (message.ok) pending.resolve(message.data);
  else pending.reject(new Error(message.error || 'Apps Script request failed.'));
});

/* ══════════════════════════════════════════════════════════════════════
   LOAD ALL
   ══════════════════════════════════════════════════════════════════════ */
async function loadAll() {
  setStatus(false, 'Loading planner data…');
  const data = await api('getInitialData', {}, 60000);
  ['tasks','goals','projects','habits','notes','reviews','clients','leads','invoices','expenses']
    .forEach(key => S[key] = Array.isArray(data[key]) ? data[key] : []);
  if (data.spreadsheetUrl) $('sheetLink').href = data.spreadsheetUrl;
  renderAll();
  setStatus(true, 'Connected · Google Sheets');
  const results = await Promise.allSettled([loadDiary(), loadHabits(), loadCalendarData(), loadBusiness()]);
  const calendarResult = results[2];
  if (calendarResult.status === 'rejected') {
    $('calendarWidget').innerHTML =
      `<div class="empty-state">Calendar could not load: ${escapeHtml(calendarResult.reason.message)}. Other modules remain available.</div>`;
  }
}

async function loadBusiness() {
  try {
    S.business = await api('getBusinessDashboard', {}, 30000);
    renderBusinessDashboard();
  } catch (e) {
    console.warn('Business dashboard failed:', e.message);
  }
}

/* ══════════════════════════════════════════════════════════════════════
   VIEWS
   ══════════════════════════════════════════════════════════════════════ */
function openView(view) {
  document.querySelectorAll('.view').forEach(el => el.classList.remove('active'));
  const target = $(view);
  if (!target) return;
  target.classList.add('active');
  document.querySelectorAll('.nav').forEach(b =>
    b.classList.toggle('active', b.dataset.view === view));
  $('viewTitle').textContent = TITLES[view] || 'Raveone Planner';
  if (view === 'diary') loadDiary();
  if (view === 'calendar' && S.calendar) S.calendar.updateSize();
  if (view === 'documents') loadDrive();
  if (view === 'habits') loadHabits();
  if (view === 'clients' || view === 'leads' || view === 'invoices' || view === 'expenses') loadBusiness();
}

/* ══════════════════════════════════════════════════════════════════════
   RENDER ALL
   ══════════════════════════════════════════════════════════════════════ */
function renderAll() {
  renderDashboard();
  renderTasks();
  renderGoals();
  renderProjects();
  renderNotes();
  renderWorkspaceSummaries();
  renderHabits();
  renderClients();
  renderLeads();
  renderInvoices();
  renderExpenses();
  renderBusinessDashboard();
}

/* ══════════════════════════════════════════════════════════════════════
   DASHBOARD
   ══════════════════════════════════════════════════════════════════════ */
function visibleTasks() {
  return S.tasks.filter(t => S.workspace === 'all' || t.workspace === S.workspace);
}

function renderDashboard() {
  const tasks = visibleTasks();
  $('statOpen').textContent = tasks.filter(t => t.status !== 'Done').length;
  $('statDone').textContent = tasks.filter(t => t.status === 'Done').length;
  $('statGoals').textContent = S.goals.filter(g =>
    g.status !== 'Completed' && (S.workspace === 'all' || g.workspace === S.workspace)).length;
  $('statProjects').textContent = S.projects.filter(p =>
    p.status !== 'Completed' && (S.workspace === 'all' || p.workspace === S.workspace)).length;

  const priorities = (S.diary && S.diary.priorities) || [];
  $('dashPriorities').innerHTML = priorities.filter(Boolean).map((v, i) =>
    `<div class="task-row"><span class="tag">P${i + 1}</span><div class="task-copy"><b>${escapeHtml(v)}</b></div></div>`
  ).join('') || '<div class="empty-state">Add your priorities in Daily Diary.</div>';

  $('dashTasks').innerHTML = tasks.filter(t => t.status !== 'Done').slice(0, 5).map(taskHtml).join('')
    || '<div class="empty-state">No open tasks. Enjoy the breathing room.</div>';

  $('dashEvents').innerHTML = S.events.slice(0, 5).map(eventHtml).join('')
    || '<div class="empty-state">No upcoming events from Google Calendar.</div>';
}

function renderBusinessDashboard() {
  if (!S.business) return;
  const b = S.business;
  const el = $('businessStats');
  if (!el) return;
  el.innerHTML = `
    <article class="stat"><span>Revenue this month</span><b>${money(b.thisMonthRevenue)}</b><small>${escapeHtml(b.thisMonth)}</small></article>
    <article class="stat"><span>Expenses this month</span><b>${money(b.thisMonthExpenses)}</b><small>${escapeHtml(b.thisMonth)}</small></article>
    <article class="stat"><span>Net profit</span><b>${money(b.thisMonthProfit)}</b><small>Revenue − expenses</small></article>
    <article class="stat"><span>Outstanding invoices</span><b>${money(b.outstandingTotal)}</b><small>${b.outstandingCount} invoice${b.outstandingCount === 1 ? '' : 's'}${b.overdueCount > 0 ? ' · ' + b.overdueCount + ' overdue' : ''}</small></article>
    <article class="stat"><span>Active leads</span><b>${b.activeLeads}</b><small>In pipeline</small></article>
    <article class="stat"><span>Active clients</span><b>${b.activeClients}</b><small>Current customers</small></article>
  `;
}

/* ══════════════════════════════════════════════════════════════════════
   TASKS
   ══════════════════════════════════════════════════════════════════════ */
function taskHtml(task, withCheckbox = false) {
  return `<div class="task-row">${withCheckbox
    ? `<input type="checkbox" data-done="${escapeHtml(task.id)}" ${task.status === 'Done' ? 'checked' : ''} aria-label="Mark ${escapeHtml(task.title)} complete">`
    : ''}<div class="task-copy"><b>${escapeHtml(task.title)}</b><small>${escapeHtml(task.workspace === 'personal' ? 'My Life' : 'My Work')} · ${escapeHtml(task.dueDate || 'No due date')}${task.project ? ' · ' + escapeHtml(task.project) : ''}</small></div><span class="tag ${escapeHtml(task.priority || 'Medium')}">${escapeHtml(task.priority || 'Medium')}</span></div>`;
}

function renderTasks() {
  const status = $('taskStatusFilter').value;
  const workspace = $('taskWsFilter').value;
  const priority = $('taskPriorityFilter').value;
  const rows = S.tasks.filter(t =>
    (status === 'all' || (status === 'Done' ? t.status === 'Done' : t.status !== 'Done')) &&
    (workspace === 'all' || t.workspace === workspace) &&
    (priority === 'all' || t.priority === priority));
  $('taskRows').innerHTML = rows.map(t => taskHtml(t, true)).join('')
    || '<div class="empty-state">No tasks match these filters.</div>';
}

async function updateTask(id, done) {
  const task = S.tasks.find(t => t.id === id);
  if (!task) return;
  const old = task.status;
  task.status = done ? 'Done' : 'Open';
  renderAll();
  try {
    await api('updateTask', { id, status: task.status });
    const fresh = await api('getInitialData');
    S.tasks = fresh.tasks || [];
    renderAll();
    toast('Task updated.');
  } catch (error) {
    task.status = old;
    renderAll();
    toast(error.message, true);
  }
}

/* ══════════════════════════════════════════════════════════════════════
   GOALS / PROJECTS / NOTES
   ══════════════════════════════════════════════════════════════════════ */
function renderGoals() {
  $('goalRows').innerHTML = S.goals.map(g =>
    `<article class="entity-card"><span class="kicker">${escapeHtml(g.area || 'Goal')} · ${escapeHtml(g.workspace || '')}</span><h3>${escapeHtml(g.title)}</h3><p>${escapeHtml(g.description || '')}</p><small>Target ${escapeHtml(g.dueDate || 'Not set')}</small></article>`
  ).join('') || '<div class="empty-state">Add a goal to give your year direction.</div>';
}

function renderProjects() {
  $('projectRows').innerHTML = S.projects.map(p =>
    `<article class="entity-card"><span class="kicker">${escapeHtml(p.workspace)} · ${escapeHtml(p.status)}</span><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.description || '')}</p><small>${escapeHtml(p.dueDate || 'No target date')}</small></article>`
  ).join('') || '<div class="empty-state">No projects yet. Start with one meaningful outcome.</div>';
}

function renderNotes() {
  $('noteRows').innerHTML = S.notes.map(n =>
    `<article class="entity-card"><span class="kicker">${escapeHtml(n.category || 'Note')} · ${escapeHtml(n.workspace || '')}</span><h3>${escapeHtml(n.title)}</h3><p>${escapeHtml(n.body)}</p></article>`
  ).join('') || '<div class="empty-state">No notes saved yet.</div>';
}

function renderWorkspaceSummaries() {
  ['personal', 'professional'].forEach(workspace => {
    const el = $(workspace === 'personal' ? 'personalSummary' : 'professionalSummary');
    if (!el) return;
    el.innerHTML = `
      <article class="entity-card"><span class="kicker">OPEN TASKS</span><h3>${S.tasks.filter(t => t.workspace === workspace && t.status !== 'Done').length}</h3></article>
      <article class="entity-card"><span class="kicker">PROJECTS</span><h3>${S.projects.filter(p => p.workspace === workspace).length}</h3></article>
      <article class="entity-card"><span class="kicker">GOALS</span><h3>${S.goals.filter(g => g.workspace === workspace).length}</h3></article>
    `;
  });
}

/* ══════════════════════════════════════════════════════════════════════
   HABITS
   ══════════════════════════════════════════════════════════════════════ */
function renderHabits() {
  if (!$('habitRows')) return;
  const checks = S.habitChecks || [];
  const active = S.habits.filter(h => h.status !== 'Inactive');
  $('habitRows').innerHTML = active.map(h =>
    `<div class="habit-row"><input type="checkbox" data-habit="${escapeHtml(h.id)}" ${checks.some(c => c.habitId === h.id && c.done) ? 'checked' : ''} aria-label="Mark ${escapeHtml(h.title)} done"><b>${escapeHtml(h.title)}</b><span class="tag">${escapeHtml(h.frequency || 'Daily')}</span></div>`
  ).join('') || '<div class="empty-state">Add a habit to start tracking consistency.</div>';
}

/* ══════════════════════════════════════════════════════════════════════
   MSME: CLIENTS
   ══════════════════════════════════════════════════════════════════════ */
function renderClients() {
  const el = $('clientRows');
  if (!el) return;
  el.innerHTML = S.clients.map(c => `
    <article class="entity-card">
      <span class="kicker">${escapeHtml(c.status || 'Active')}</span>
      <h3>${escapeHtml(c.name)}</h3>
      <p>${escapeHtml(c.company || '')}</p>
      <small>${escapeHtml(c.phone || '')}${c.email ? ' · ' + escapeHtml(c.email) : ''}</small>
      <div class="card-actions">
        <button class="mini" data-edit-client="${escapeHtml(c.id)}">Edit</button>
        <button class="mini danger" data-delete-client="${escapeHtml(c.id)}">Delete</button>
      </div>
    </article>
  `).join('') || '<div class="empty-state">No clients yet. Add your first customer to get started.</div>';

  el.querySelectorAll('[data-edit-client]').forEach(b =>
    b.addEventListener('click', () => editClient(b.dataset.editClient)));
  el.querySelectorAll('[data-delete-client]').forEach(b =>
    b.addEventListener('click', () => deleteClient(b.dataset.deleteClient)));
}

function editClient(id) {
  const c = S.clients.find(x => x.id === id);
  if (!c) return;
  openModal('client');
  setTimeout(() => {
    const f = $('modalFields');
    Object.keys(c).forEach(k => {
      const input = f.querySelector(`[name="${k}"]`);
      if (input) input.value = c[k] || '';
    });
  }, 10);
}

async function deleteClient(id) {
  if (!confirm('Delete this client?')) return;
  try {
    await api('deleteClient', { id });
    S.clients = S.clients.filter(c => c.id !== id);
    renderClients();
    toast('Client deleted.');
  } catch (e) { toast(e.message, true); }
}

/* ══════════════════════════════════════════════════════════════════════
   MSME: LEADS
   ══════════════════════════════════════════════════════════════════════ */
function renderLeads() {
  const el = $('leadRows');
  if (!el) return;
  const statuses = ['New', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Lost'];
  const grouped = {};
  statuses.forEach(s => grouped[s] = S.leads.filter(l => l.status === s));

  el.innerHTML = statuses.map(status => `
    <div class="lead-col">
      <h4>${status} <span class="count">${grouped[status].length}</span></h4>
      ${grouped[status].map(l => `
        <div class="lead-card" data-lead-id="${escapeHtml(l.id)}">
          <b>${escapeHtml(l.name)}</b>
          <small>${escapeHtml(l.company || '')}</small>
          <span class="lead-value">${l.value ? money(l.value) : ''}</span>
          <div class="lead-actions">
            <button class="mini" data-edit-lead="${escapeHtml(l.id)}">Edit</button>
            ${status !== 'Won' && status !== 'Lost'
              ? `<button class="mini success" data-convert-lead="${escapeHtml(l.id)}">Convert</button>`
              : ''}
            <button class="mini danger" data-delete-lead="${escapeHtml(l.id)}">✕</button>
          </div>
        </div>
      `).join('') || '<div class="empty-state small">No leads</div>'}
    </div>
  `).join('');

  el.querySelectorAll('[data-edit-lead]').forEach(b =>
    b.addEventListener('click', () => editLead(b.dataset.editLead)));
  el.querySelectorAll('[data-convert-lead]').forEach(b =>
    b.addEventListener('click', () => convertLead(b.dataset.convertLead)));
  el.querySelectorAll('[data-delete-lead]').forEach(b =>
    b.addEventListener('click', () => deleteLead(b.dataset.deleteLead)));
}

function editLead(id) {
  const l = S.leads.find(x => x.id === id);
  if (!l) return;
  openModal('lead');
  setTimeout(() => {
    const f = $('modalFields');
    Object.keys(l).forEach(k => {
      const input = f.querySelector(`[name="${k}"]`);
      if (input) input.value = l[k] || '';
    });
  }, 10);
}

async function convertLead(id) {
  if (!confirm('Convert this lead to a client?')) return;
  try {
    const result = await api('convertLeadToClient', { id });
    S.clients.unshift(result.client);
    const lead = S.leads.find(l => l.id === id);
    if (lead) lead.status = 'Won';
    renderLeads();
    renderClients();
    toast('Lead converted to client.');
  } catch (e) { toast(e.message, true); }
}

async function deleteLead(id) {
  if (!confirm('Delete this lead?')) return;
  try {
    await api('deleteLead', { id });
    S.leads = S.leads.filter(l => l.id !== id);
    renderLeads();
    toast('Lead deleted.');
  } catch (e) { toast(e.message, true); }
}

/* ══════════════════════════════════════════════════════════════════════
   MSME: INVOICES
   ══════════════════════════════════════════════════════════════════════ */
function renderInvoices() {
  const el = $('invoiceRows');
  if (!el) return;
  const sorted = [...S.invoices].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  el.innerHTML = sorted.map(inv => {
    const overdue = inv.status !== 'Paid' && inv.status !== 'Cancelled' &&
                    inv.dueDate && inv.dueDate < today();
    const cls = overdue ? 'overdue' : (inv.status || 'Sent').toLowerCase();
    return `
      <article class="invoice-card ${cls}">
        <div class="invoice-head">
          <b>${escapeHtml(inv.invoiceNumber || 'INV')}</b>
          <span class="tag ${escapeHtml(inv.status || 'Sent')}">${escapeHtml(overdue ? 'OVERDUE' : (inv.status || 'Sent'))}</span>
        </div>
        <h3>${escapeHtml(inv.clientName || '')}</h3>
        <p class="invoice-desc">${escapeHtml(inv.description || '')}</p>
        <div class="invoice-meta">
          <span>${escapeHtml(inv.date || '')}</span>
          ${inv.dueDate ? `<span>Due ${escapeHtml(inv.dueDate)}</span>` : ''}
        </div>
        <div class="invoice-total">
          <small>Subtotal ${money(inv.subtotal)}${inv.taxRate ? ' · GST ' + inv.taxRate + '%' : ''}</small>
          <b>${money(inv.total)}</b>
        </div>
        <div class="card-actions">
          ${inv.status !== 'Paid' ? `<button class="mini success" data-paid-invoice="${escapeHtml(inv.id)}">Mark paid</button>` : ''}
          <button class="mini" data-edit-invoice="${escapeHtml(inv.id)}">Edit</button>
          <button class="mini danger" data-delete-invoice="${escapeHtml(inv.id)}">Delete</button>
        </div>
      </article>
    `;
  }).join('') || '<div class="empty-state">No invoices yet. Create your first one.</div>';

  el.querySelectorAll('[data-paid-invoice]').forEach(b =>
    b.addEventListener('click', () => markInvoicePaid(b.dataset.paidInvoice)));
  el.querySelectorAll('[data-edit-invoice]').forEach(b =>
    b.addEventListener('click', () => editInvoice(b.dataset.editInvoice)));
  el.querySelectorAll('[data-delete-invoice]').forEach(b =>
    b.addEventListener('click', () => deleteInvoice(b.dataset.deleteInvoice)));
}

function editInvoice(id) {
  const inv = S.invoices.find(x => x.id === id);
  if (!inv) return;
  openModal('invoice');
  setTimeout(() => {
    const f = $('modalFields');
    Object.keys(inv).forEach(k => {
      const input = f.querySelector(`[name="${k}"]`);
      if (input) input.value = inv[k] || '';
    });
  }, 10);
}

async function markInvoicePaid(id) {
  try {
    const updated = await api('markInvoicePaid', { id });
    const idx = S.invoices.findIndex(i => i.id === id);
    if (idx >= 0) S.invoices[idx] = Object.assign(S.invoices[idx], updated);
    renderInvoices();
    loadBusiness();
    toast('Invoice marked paid.');
  } catch (e) { toast(e.message, true); }
}

async function deleteInvoice(id) {
  if (!confirm('Delete this invoice?')) return;
  try {
    await api('deleteInvoice', { id });
    S.invoices = S.invoices.filter(i => i.id !== id);
    renderInvoices();
    loadBusiness();
    toast('Invoice deleted.');
  } catch (e) { toast(e.message, true); }
}

/* ══════════════════════════════════════════════════════════════════════
   MSME: EXPENSES
   ══════════════════════════════════════════════════════════════════════ */
function renderExpenses() {
  const el = $('expenseRows');
  if (!el) return;
  const sorted = [...S.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  el.innerHTML = sorted.map(e => `
    <div class="expense-row">
      <div class="expense-cat">${escapeHtml(e.category || 'Other')}</div>
      <div class="expense-copy">
        <b>${escapeHtml(e.description || e.vendor || 'Expense')}</b>
        <small>${escapeHtml(e.date || '')}${e.vendor ? ' · ' + escapeHtml(e.vendor) : ''}${e.paymentMethod ? ' · ' + escapeHtml(e.paymentMethod) : ''}</small>
      </div>
      <b class="expense-amount">${money(e.amount)}</b>
      <button class="mini danger" data-delete-expense="${escapeHtml(e.id)}">✕</button>
    </div>
  `).join('') || '<div class="empty-state">No expenses recorded yet.</div>';

  el.querySelectorAll('[data-delete-expense]').forEach(b =>
    b.addEventListener('click', () => deleteExpense(b.dataset.deleteExpense)));
}

async function deleteExpense(id) {
  if (!confirm('Delete this expense?')) return;
  try {
    await api('deleteExpense', { id });
    S.expenses = S.expenses.filter(e => e.id !== id);
    renderExpenses();
    loadBusiness();
    toast('Expense deleted.');
  } catch (e) { toast(e.message, true); }
}

/* ══════════════════════════════════════════════════════════════════════
   MODALS
   ══════════════════════════════════════════════════════════════════════ */
function openModal(type, forcedWorkspace) {
  const selected = forcedWorkspace || 'professional';
  const workspaceField = `
    <label>Workspace</label>
    <select name="workspace">
      <option value="personal" ${selected === 'personal' ? 'selected' : ''}>My Life</option>
      <option value="professional" ${selected === 'professional' ? 'selected' : ''}>My Work</option>
    </select>
  `;
  const clientOptions = '<option value="">— None —</option>' +
    S.clients.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}${c.company ? ' (' + escapeHtml(c.company) + ')' : ''}</option>`).join('');

  const forms = {
    task: ['Add task', `<label>Task</label><input name="title" maxlength="250" required autofocus>${workspaceField}<label>Priority</label><select name="priority"><option>Medium</option><option>High</option><option>Low</option></select><label>Due date</label><input name="dueDate" type="date"><label>Reminder (minutes before 9 AM on due date)</label><input name="reminderMinutes" type="number" min="0" max="10080" value="30"><label>Repeat</label><select name="recurrence"><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select><label>Project / category</label><input name="project" maxlength="120">`],
    goal: ['Add goal', `<label>Goal</label><input name="title" maxlength="250" required>${workspaceField}<label>Area</label><select name="area"><option>Personal</option><option>Professional</option><option>Financial</option><option>Learning</option><option>Wellbeing</option><option>Family</option><option>Spiritual</option></select><label>Description</label><textarea name="description" rows="3"></textarea><label>Target date</label><input name="dueDate" type="date">`],
    project: ['Add project', `<label>Project name</label><input name="title" maxlength="250" required>${workspaceField}<label>Description</label><textarea name="description" rows="3"></textarea><label>Target date</label><input name="dueDate" type="date">`],
    habit: ['Add habit', `<label>Habit</label><input name="title" maxlength="200" required>${workspaceField}<label>Frequency</label><select name="frequency"><option>Daily</option><option>Weekdays</option><option>Weekly</option></select>`],
    note: ['New note', `<label>Title</label><input name="title" maxlength="250" required>${workspaceField}<label>Category</label><input name="category" maxlength="80"><label>Note</label><textarea name="body" rows="5" required></textarea>`],
    event: ['Add event / time block', `<label>Event title</label><input name="title" maxlength="250" required><label>Start</label><input name="start" type="datetime-local" required><label>End</label><input name="end" type="datetime-local" required><label>Description</label><textarea name="description" rows="3"></textarea>`],
    client: ['Add client', `<label>Contact name</label><input name="name" maxlength="250" required autofocus><label>Company</label><input name="company" maxlength="250"><label>Phone</label><input name="phone" maxlength="30"><label>Email</label><input name="email" type="email" maxlength="120"><label>Address</label><textarea name="address" rows="2"></textarea><label>GSTIN</label><input name="gstin" maxlength="20"><label>Status</label><select name="status"><option>Active</option><option>VIP</option><option>Inactive</option></select><label>Notes</label><textarea name="notes" rows="2"></textarea>`],
    lead: ['Add lead', `<label>Contact name</label><input name="name" maxlength="250" required autofocus><label>Company</label><input name="company" maxlength="250"><label>Phone</label><input name="phone" maxlength="30"><label>Email</label><input name="email" type="email" maxlength="120"><label>Source</label><input name="source" placeholder="Referral, Website, Cold call..." maxlength="80"><label>Status</label><select name="status"><option>New</option><option>Contacted</option><option>Qualified</option><option>Proposal</option><option>Won</option><option>Lost</option></select><label>Estimated value (₹)</label><input name="value" type="number" min="0" step="0.01"><label>Next follow-up</label><input name="nextFollowUp" type="date"><label>Notes</label><textarea name="notes" rows="2"></textarea>`],
    invoice: ['New invoice', `<label>Invoice number (auto if blank)</label><input name="invoiceNumber" placeholder="Leave blank to auto-generate" maxlength="40"><label>Client</label><select name="clientId" id="invoiceClientSelect">${clientOptions}</select><label>Client name (editable)</label><input name="clientName" maxlength="250" required><label>Invoice date</label><input name="date" type="date" required value="${today()}"><label>Due date</label><input name="dueDate" type="date"><label>Description</label><textarea name="description" rows="2" placeholder="Services rendered / goods supplied"></textarea><label>Subtotal (₹, before tax)</label><input name="subtotal" type="number" min="0" step="0.01" required value="0"><label>GST rate (%)</label><input name="taxRate" type="number" min="0" max="100" step="0.01" value="18"><label>Status</label><select name="status"><option value="Sent">Sent</option><option value="Draft">Draft</option><option value="Paid">Paid</option><option value="Overdue">Overdue</option></select><label>Notes</label><textarea name="notes" rows="2"></textarea>`],
    expense: ['Add expense', `<label>Date</label><input name="date" type="date" required value="${today()}"><label>Category</label><select name="category"><option>Operations</option><option>Rent</option><option>Utilities</option><option>Salaries</option><option>Marketing</option><option>Travel</option><option>Office Supplies</option><option>Professional Fees</option><option>Software</option><option>Other</option></select><label>Vendor / payee</label><input name="vendor" maxlength="200"><label>Description</label><input name="description" maxlength="250"><label>Amount (₹)</label><input name="amount" type="number" min="0" step="0.01" required><label>Payment method</label><select name="paymentMethod"><option>Bank Transfer</option><option>Cash</option><option>UPI</option><option>Card</option><option>Cheque</option><option>Other</option></select><label>Notes</label><textarea name="notes" rows="2"></textarea>`]
  };

  const form = forms[type];
  if (!form) { toast('Unknown form type: ' + type, true); return; }
  $('modalTitle').textContent = form[0];
  $('modalFields').innerHTML = form[1];
  $('modal').dataset.type = type;
  $('modal').showModal();

  /* Wire client select → auto-fill name on invoice form */
  const clientSelect = $('invoiceClientSelect');
  if (clientSelect) {
    clientSelect.addEventListener('change', e => {
      const c = S.clients.find(x => x.id === e.target.value);
      const nameInput = $('modalFields').querySelector('[name="clientName"]');
      if (c && nameInput) nameInput.value = c.name;
    });
  }
}

async function saveModal(event) {
  event.preventDefault();
  const type = $('modal').dataset.type;
  const form = $('modalForm');
  const data = Object.fromEntries(new FormData(form).entries());

  /* Route to the right action */
  const actionMap = {
    task:    data.id ? 'updateTask' : 'createTask',
    goal:    'createGoal',
    project: 'createProject',
    habit:   'createHabit',
    note:    'createNote',
    event:   'createEvent',
    client:  data.id ? 'updateClient' : 'createClient',
    lead:    data.id ? 'updateLead' : 'createLead',
    invoice: data.id ? 'updateInvoice' : 'createInvoice',
    expense: 'createExpense'
  };
  const action = actionMap[type];

  /* Attach id if editing */
  const existingId = form.dataset.editingId;
  if (existingId) data.id = existingId;

  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  submit.textContent = 'Saving…';

  try {
    const record = await api(action, data, 90000);

    /* Update local state */
    const keyMap = {
      task: 'tasks', goal: 'goals', project: 'projects', habit: 'habits',
      note: 'notes', event: 'events', client: 'clients', lead: 'leads',
      invoice: 'invoices', expense: 'expenses'
    };
    const key = keyMap[type];
    if (key) {
      if (existingId) {
        const idx = S[key].findIndex(x => x.id === existingId);
        if (idx >= 0) S[key][idx] = Object.assign(S[key][idx], record);
      } else {
        S[key].unshift(record);
      }
    }

    $('modal').close();
    form.reset();
    delete form.dataset.editingId;
    renderAll();
    if (type === 'event' && S.calendar) renderCalendar();
    if (type === 'habit') await loadHabits();
    if (['client', 'lead', 'invoice', 'expense'].includes(type)) loadBusiness();
    toast('Saved successfully.');
  } catch (error) {
    toast(error.message, true);
  } finally {
    submit.disabled = false;
    submit.textContent = 'Save';
  }
}

/* ══════════════════════════════════════════════════════════════════════
   DIARY
   ══════════════════════════════════════════════════════════════════════ */
async function loadDiary() {
  try {
    const data = await api('getDiary', { date: $('diaryDate').value || today() });
    S.diary = data;
    const priorities = data.priorities || [];
    ['p1', 'p2', 'p3'].forEach((id, i) => $(id).value = priorities[i] || '');
    $('diarySchedule').value = data.schedule || '';
    $('diaryJournal').value = data.journal || '';
    $('diaryGratitude').value = data.gratitude || '';
    $('diaryTomorrow').value = data.tomorrow || '';
    $('diaryMessage').textContent = 'Diary loaded.';
    renderDashboard();
  } catch (error) {
    $('diaryMessage').textContent = error.message;
    throw error;
  }
}

async function saveDiary() {
  const button = $('saveDiary');
  const data = {
    date: $('diaryDate').value,
    priorities: [$('p1').value, $('p2').value, $('p3').value],
    schedule: $('diarySchedule').value,
    journal: $('diaryJournal').value,
    gratitude: $('diaryGratitude').value,
    tomorrow: $('diaryTomorrow').value
  };
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    S.diary = await api('saveDiary', data, 60000);
    $('diaryMessage').textContent = 'Saved to Google Sheets · ' + new Date().toLocaleTimeString();
    renderDashboard();
    toast('Diary saved.');
  } catch (error) {
    $('diaryMessage').textContent = 'Save failed: ' + error.message;
    toast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = 'Save diary';
  }
}

/* ══════════════════════════════════════════════════════════════════════
   CALENDAR
   ══════════════════════════════════════════════════════════════════════ */
async function loadCalendarData() {
  S.events = await api('getEvents', {}, 60000);
  renderCalendar();
  renderDashboard();
}

function eventToCalendar(event) {
  return {
    id: event.id, title: event.title,
    start: event.start, end: event.end || undefined,
    allDay: !!event.allDay,
    extendedProps: { description: event.description || '' }
  };
}

function renderCalendar() {
  if (!window.FullCalendar) {
    $('calendarWidget').innerHTML = '<div class="empty-state">Calendar library did not load. Check your internet connection.</div>';
    return;
  }
  if (S.calendar) {
    S.calendar.removeAllEvents();
    S.events.forEach(e => S.calendar.addEvent(eventToCalendar(e)));
    S.calendar.updateSize();
    return;
  }
  S.calendar = new FullCalendar.Calendar($('calendarWidget'), {
    initialView: 'timeGridWeek', height: 'auto', nowIndicator: true,
    editable: true, selectable: true, dayMaxEvents: true,
    headerToolbar: {
      left: 'prev,next today', center: 'title',
      right: 'dayGridMonth,timeGridWeek,timeGridDay'
    },
    events: S.events.map(eventToCalendar),
    select: info => {
      openModal('event');
      setTimeout(() => {
        const f = $('modalFields');
        f.querySelector('[name="start"]').value = toLocalInput(info.start);
        f.querySelector('[name="end"]').value = toLocalInput(info.end);
      }, 10);
      S.calendar.unselect();
    },
    eventDrop: info => moveEvent(info.event, info.revert),
    eventResize: info => moveEvent(info.event, info.revert),
    eventClick: info => {
      if (confirm('Delete this Google Calendar event?')) deleteEvent(info.event.id, () => info.event.remove());
    }
  });
  S.calendar.render();
}

function toLocalInput(date) {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 16);
}

async function moveEvent(event, revert) {
  try {
    await api('updateEvent', {
      id: event.id,
      start: event.start.toISOString(),
      end: (event.end || event.start).toISOString()
    }, 60000);
    toast('Calendar event updated.');
  } catch (error) {
    revert();
    toast(error.message, true);
  }
}

async function deleteEvent(id, remove) {
  try {
    await api('deleteEvent', { id }, 60000);
    remove();
    S.events = S.events.filter(e => e.id !== id);
    renderDashboard();
    toast('Calendar event deleted.');
  } catch (error) { toast(error.message, true); }
}

async function syncCalendar() {
  const button = $('syncCalendar');
  button.disabled = true;
  button.textContent = 'Syncing…';
  try {
    S.events = await api('syncCalendar', {}, 60000);
    renderCalendar();
    renderDashboard();
    toast('Google Calendar synchronised.');
  } catch (error) { toast(error.message, true); }
  finally {
    button.disabled = false;
    button.textContent = '↻ Sync Google Calendar';
  }
}

function eventHtml(event) {
  return `<div class="event-row"><span class="event-date">${escapeHtml(event.dateLabel || '')}</span><div class="task-copy"><b>${escapeHtml(event.title)}</b><small>${escapeHtml(event.timeLabel || '')}</small></div></div>`;
}

/* ══════════════════════════════════════════════════════════════════════
   HABITS
   ══════════════════════════════════════════════════════════════════════ */
async function loadHabits() {
  S.habitChecks = await api('getHabitsForDate', { date: $('habitDate').value || today() });
  renderHabits();
}

async function markHabit(id, done) {
  try {
    await api('markHabit', { id, date: $('habitDate').value || today(), done });
    const check = S.habitChecks.find(c => c.habitId === id);
    if (check) check.done = done;
    else S.habitChecks.push({ habitId: id, date: $('habitDate').value, done });
    renderHabits();
  } catch (error) {
    toast(error.message, true);
    await loadHabits();
  }
}

/* ══════════════════════════════════════════════════════════════════════
   DRIVE
   ══════════════════════════════════════════════════════════════════════ */
async function loadDrive() {
  $('driveRows').innerHTML = '<div class="loading-state">Loading files from Google Drive…</div>';
  try {
    const files = await api('listDriveFiles', {}, 60000);
    $('driveRows').innerHTML = files.map(f =>
      `<div class="drive-row"><span>▤</span><a href="${escapeHtml(f.url)}" target="_blank" rel="noopener">${escapeHtml(f.name)}</a><small>${escapeHtml(f.mimeType)} · ${escapeHtml(f.modified || '')}</small></div>`
    ).join('') || '<div class="empty-state">No files in the planner folder yet.</div>';
  } catch (error) {
    $('driveRows').innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
}

async function uploadFile() {
  const file = $('driveFile').files[0];
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    toast('Please choose a file smaller than 8 MB.', true);
    return;
  }
  $('uploadDrive').disabled = true;
  $('uploadDrive').textContent = 'Uploading…';
  try {
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error('Could not read this file.'));
      reader.readAsDataURL(file);
    });
    await api('uploadDriveFile', {
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      base64: base64
    }, 120000);
    $('driveFile').value = '';
    toast('File uploaded to Google Drive.');
    await loadDrive();
  } catch (error) { toast(error.message, true); }
  finally {
    $('uploadDrive').disabled = false;
    $('uploadDrive').textContent = '＋ Upload file';
  }
}

/* ══════════════════════════════════════════════════════════════════════
   REPORTS / EXPORTS / BACKUP / TRIGGERS
   ══════════════════════════════════════════════════════════════════════ */
async function generateReport(period) {
  try {
    const report = await api('generateReport', { period }, 90000);
    $('reportRows').innerHTML =
      `<article class="report-card"><h3>${escapeHtml(report.title)}</h3><pre>${escapeHtml(report.body)}</pre></article>` +
      $('reportRows').innerHTML;
    toast('Report generated and saved.');
  } catch (error) { toast(error.message, true); }
}

async function exportJson() {
  try {
    const data = await api('exportAll', {}, 120000);
    downloadFile('raveone-planner-export.json', JSON.stringify(data, null, 2), 'application/json');
  } catch (error) { toast(error.message, true); }
}

async function exportCsv() {
  try {
    const csv = await api('exportTasksCsv', {}, 60000);
    downloadFile('raveone-tasks.csv', csv, 'text/csv;charset=utf-8');
  } catch (error) { toast(error.message, true); }
}

function downloadFile(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function backupNow() {
  const button = $('backupNow');
  button.disabled = true;
  try {
    const result = await api('backupDatabase', {}, 120000);
    $('backupMessage').innerHTML =
      `Backup created: <a href="${escapeHtml(result.url)}" target="_blank" rel="noopener">${escapeHtml(result.name)}</a>`;
    toast('Spreadsheet backup created in Drive.');
  } catch (error) {
    $('backupMessage').textContent = error.message;
    toast(error.message, true);
  } finally { button.disabled = false; }
}

async function installTriggers() {
  try {
    const result = await api('installAutomations', {}, 60000);
    toast(result.message);
  } catch (error) { toast(error.message, true); }
}

/* ══════════════════════════════════════════════════════════════════════
   SEARCH
   ══════════════════════════════════════════════════════════════════════ */
let searchTimer = null;
function debounceSearch() {
  clearTimeout(searchTimer);
  const query = $('globalSearch').value.trim();
  if (!query) {
    $('searchResults').hidden = true;
    $('searchResults').innerHTML = '';
    return;
  }
  searchTimer = setTimeout(() => runSearch(query), 400);
}

async function runSearch(query) {
  try {
    const hits = await api('search', { query }, 60000);
    $('searchResults').hidden = false;
    $('searchResults').innerHTML = hits.length
      ? hits.slice(0, 20).map(hit =>
          `<div class="search-hit"><b>${escapeHtml(hit.type)} · ${escapeHtml(hit.title)}</b><small>${escapeHtml(hit.date || '')} ${escapeHtml(hit.snippet || '')}</small></div>`
        ).join('')
      : '<div class="empty-state">No matches found.</div>';
  } catch (error) {
    $('searchResults').hidden = false;
    $('searchResults').textContent = error.message;
  }
}

/* ══════════════════════════════════════════════════════════════════════
   UTILITIES
   ══════════════════════════════════════════════════════════════════════ */
function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function toast(message, isError = false) {
  let node = $('toast');
  if (!node) {
    node = document.createElement('div');
    node.id = 'toast';
    node.className = 'toast';
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.classList.toggle('error', !!isError);
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 5000);
}

/* ══════════════════════════════════════════════════════════════════════
   LIFE COMPASS + AI
   ══════════════════════════════════════════════════════════════════════ */
async function saveLifeLog(event) {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form).entries());
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    await api('saveLifeLog', data, 60000);
    $('lifeLogStatus').textContent = 'Saved to your planner database.';
    form.elements.namedItem('intention').value = '';
    form.elements.namedItem('action').value = '';
    form.elements.namedItem('reflection').value = '';
    toast('Life-planning entry saved.');
  } catch (error) {
    $('lifeLogStatus').textContent = error.message;
    toast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = 'Save life-planning entry';
  }
}

async function generateAiPlan() {
  const button = $('generateAiPlan');
  const output = $('aiPlanOutput');
  const status = $('aiPlanStatus');
  button.disabled = true;
  button.textContent = 'Creating plan…';
  status.textContent = 'Reviewing your tasks, goals, projects and life priorities. This may take up to two minutes.';
  output.hidden = true;
  try {
    const result = await api('generateAiPlan', {
      horizon: $('aiHorizon').value,
      context: $('aiContext').value
    }, 150000);
    output.hidden = false;
    output.innerHTML =
      `<h4>${escapeHtml(result.title || 'Your suggested plan')}</h4><div class="ai-text">${escapeHtml(result.plan || 'No plan returned.')}</div>`;
    status.textContent = 'Draft generated and archived. Review before making changes.';
    toast('AI plan generated.');
  } catch (error) {
    status.textContent = error.message;
    toast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = 'Generate my plan';
  }
}

document.addEventListener('DOMContentLoaded', init);
