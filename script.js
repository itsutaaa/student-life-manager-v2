/* =============================================
   STUDYLIFE — script.js
   ============================================= */

// ─── State ───────────────────────────────────
const state = {
  transactions:  [],
  todos:         [],
  studySessions: [],
  goals:         [],
};

let budgetType  = 'income';
let todoFilter  = 'all';

// Chart instances (kept so we can destroy before recreating)
let budgetPieInstance   = null;
let studyBarInstance    = null;
let dashStudyInstance   = null;

// ─── Storage ─────────────────────────────────
function saveState() {
  localStorage.setItem('studylife_v3', JSON.stringify(state));
}
function loadState() {
  try {
    const raw = localStorage.getItem('studylife_v3');
    if (raw) Object.assign(state, JSON.parse(raw));
  } catch (e) { /* ignore */ }
}

// ─── Theme ───────────────────────────────────
function loadTheme() {
  const saved = localStorage.getItem('studylife_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  document.getElementById('themeIcon').textContent = saved === 'dark' ? '🌙' : '☀️';
}
function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  document.getElementById('themeIcon').textContent = next === 'dark' ? '🌙' : '☀️';
  localStorage.setItem('studylife_theme', next);
  // Redraw charts to match new background
  renderBudgetChart();
  renderStudyChart();
  renderDashboard();
}

// ─── Helpers ─────────────────────────────────
function esc(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2,6); }
function today() { return new Date().toISOString().slice(0,10); }
function formatYen(n) { return '¥' + Math.abs(n).toLocaleString(); }
function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth()+1}/${d.getDate()}`;
}
function daysLeft(deadline) {
  if (!deadline) return null;
  return Math.ceil((new Date(deadline) - new Date(today())) / 86400000);
}
function minToHM(min) { return `${Math.floor(min/60)}h ${min%60}m`; }

function getChartColors() {
  const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
  return {
    gridColor:  isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)',
    textColor:  isDark ? '#9090B0' : '#48484A',
    tooltipBg:  isDark ? '#1a1a2e' : '#ffffff',
    tooltipText:isDark ? '#F0F0F8' : '#1C1C1E',
  };
}

// ─── Toast ───────────────────────────────────
let _toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// ─── Date / Greeting ─────────────────────────
function updateHeader() {
  const now  = new Date();
  const days = ['日','月','火','水','木','金','土'];
  document.getElementById('headerDate').textContent =
    `${now.getMonth()+1}/${now.getDate()}（${days[now.getDay()]}）`;

  const h = now.getHours();
  let greet = h < 5 ? '夜中も頑張っています 🌙' : h < 12 ? 'おはようございます ☀️' : h < 18 ? 'こんにちは 👋' : 'お疲れ様です 🌙';
  const el = document.getElementById('greetingText');
  if (el) el.textContent = greet;
}

// ─── Tab Navigation ──────────────────────────
function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}

function switchTab(name) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));

  // Render charts only when the tab becomes visible (canvas must be visible for correct sizing)
  if (name === 'budget')    renderBudgetChart();
  if (name === 'study')     renderStudyChart();
  if (name === 'dashboard') renderDashboard();
}

// =============================================
// DASHBOARD
// =============================================
function renderDashboard() {
  const now = new Date();
  const ym  = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;

  // This-month transactions
  const monthTx = state.transactions.filter(t => t.date && t.date.startsWith(ym));
  const income   = monthTx.filter(t => t.type === 'income').reduce((a,t) => a+t.amount, 0);
  const expense  = monthTx.filter(t => t.type === 'expense').reduce((a,t) => a+t.amount, 0);

  // All-time balance
  const allIncome  = state.transactions.filter(t=>t.type==='income').reduce((a,t)=>a+t.amount,0);
  const allExpense = state.transactions.filter(t=>t.type==='expense').reduce((a,t)=>a+t.amount,0);
  const balance    = allIncome - allExpense;

  // ToDo
  const activeTodos = state.todos.filter(t => !t.done).length;

  // Study total
  const totalMin = state.studySessions.reduce((a,s) => a+s.minutes, 0);

  // Goals avg
  const avgGoal = state.goals.length
    ? Math.round(state.goals.reduce((a,g) => a+g.progress, 0) / state.goals.length)
    : 0;

  // Update cards
  const balEl = document.getElementById('db-balance');
  balEl.textContent = (balance < 0 ? '-' : '') + formatYen(balance);

  document.getElementById('db-income').textContent  = formatYen(income);
  document.getElementById('db-expense').textContent = formatYen(expense);
  document.getElementById('db-todo').textContent    = activeTodos + '件';
  document.getElementById('db-study').textContent   = `${Math.floor(totalMin/60)}h ${totalMin%60}m`;
  document.getElementById('db-goals').textContent   = avgGoal + '%';

  // Goals preview (top 3)
  const previewEl = document.getElementById('db-goals-preview');
  if (!state.goals.length) {
    previewEl.innerHTML = '<div class="gp-item"><span class="gp-name" style="color:var(--text4)">目標がまだありません</span></div>';
  } else {
    previewEl.innerHTML = state.goals.slice(0,3).map(g => {
      const color = goalColor(g.progress);
      return `
        <div class="gp-item">
          <span class="gp-name">${esc(g.title)}</span>
          <div class="gp-track"><div class="gp-fill" style="width:${g.progress}%;background:${color}"></div></div>
          <span class="gp-pct" style="color:${color}">${g.progress}%</span>
        </div>`;
    }).join('');
  }

  // 7-day study line chart
  const labels = [];
  const data7  = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0,10);
    const mm  = `${d.getMonth()+1}/${d.getDate()}`;
    labels.push(mm);
    const min = state.studySessions.filter(s => s.date === iso).reduce((a,s) => a+s.minutes, 0);
    data7.push(+(min/60).toFixed(2));
  }

  const ctx = document.getElementById('dashStudyChart');
  if (!ctx) return;
  const c = getChartColors();

  if (dashStudyInstance) { dashStudyInstance.destroy(); dashStudyInstance = null; }

  dashStudyInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: '学習時間 (h)',
        data: data7,
        borderColor: '#7B7FF7',
        backgroundColor: 'rgba(123,127,247,0.15)',
        fill: true,
        tension: 0.45,
        pointBackgroundColor: '#7B7FF7',
        pointRadius: 5,
        pointHoverRadius: 7,
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: c.tooltipBg,
          titleColor: c.tooltipText,
          bodyColor: c.tooltipText,
          borderColor: 'rgba(123,127,247,0.4)',
          borderWidth: 1,
          callbacks: { label: ctx => ` ${ctx.parsed.y}h` }
        }
      },
      scales: {
        x: { grid: { color: c.gridColor }, ticks: { color: c.textColor, font: { size: 11 } } },
        y: { grid: { color: c.gridColor }, ticks: { color: c.textColor, font: { size: 11 }, callback: v => v + 'h' }, beginAtZero: true }
      }
    }
  });
}

// =============================================
// 家計簿
// =============================================
function setBudgetType(type) {
  budgetType = type;
  document.getElementById('typeIncome').classList.toggle('active',  type === 'income');
  document.getElementById('typeExpense').classList.toggle('active', type === 'expense');
}

function addTransaction() {
  const desc   = document.getElementById('budgetDesc').value.trim();
  const amount = parseFloat(document.getElementById('budgetAmount').value);
  const cat    = document.getElementById('budgetCategory').value;
  if (!desc)            { showToast('内容を入力してください'); return; }
  if (!amount || amount <= 0) { showToast('金額を入力してください'); return; }

  state.transactions.unshift({ id: genId(), type: budgetType, desc, amount, category: cat, date: today() });
  document.getElementById('budgetDesc').value   = '';
  document.getElementById('budgetAmount').value = '';
  saveState();
  renderBudget();
  renderBudgetChart();
  renderDashboard();
  showToast(`${budgetType === 'income' ? '収入' : '支出'} ${formatYen(amount)} を追加しました`);
}

function deleteTransaction(id) {
  state.transactions = state.transactions.filter(t => t.id !== id);
  saveState(); renderBudget(); renderBudgetChart(); renderDashboard();
}

function clearTransactions() {
  if (!confirm('取引履歴をすべて削除しますか？')) return;
  state.transactions = [];
  saveState(); renderBudget(); renderBudgetChart(); renderDashboard();
  showToast('取引履歴を削除しました');
}

function renderBudget() {
  const allIncome  = state.transactions.filter(t=>t.type==='income').reduce((a,t)=>a+t.amount,0);
  const allExpense = state.transactions.filter(t=>t.type==='expense').reduce((a,t)=>a+t.amount,0);
  const balance    = allIncome - allExpense;

  document.getElementById('totalIncome').textContent  = formatYen(allIncome);
  document.getElementById('totalExpense').textContent = formatYen(allExpense);
  const balEl = document.getElementById('balanceDisplay');
  balEl.textContent = (balance < 0 ? '-' : '') + formatYen(balance);
  balEl.style.color = balance < 0 ? 'var(--red)' : 'var(--text)';

  const list = document.getElementById('transactionList');
  if (!state.transactions.length) {
    list.innerHTML = '<div class="empty-state">まだ取引がありません</div>';
    return;
  }
  list.innerHTML = state.transactions.map(t => `
    <div class="tx-item">
      <div class="tx-left">
        <div class="tx-dot ${t.type}"></div>
        <div>
          <div class="tx-desc">${esc(t.desc)}</div>
          <div class="tx-sub">${esc(t.category || '')} · ${formatDate(t.date)}</div>
        </div>
      </div>
      <div class="tx-right">
        <div class="tx-amount ${t.type}">${t.type==='expense'?'-':'+'}${formatYen(t.amount)}</div>
        <button class="btn-icon" onclick="deleteTransaction('${t.id}')">✕</button>
      </div>
    </div>`).join('');
}

// ── Budget Chart (収入・支出の割合 — Pie) ────
function renderBudgetChart() {
  const ctx = document.getElementById('budgetPieChart');
  if (!ctx) return;

  const totalIncome  = state.transactions.filter(t=>t.type==='income').reduce((a,t)=>a+t.amount,0);
  const totalExpense = state.transactions.filter(t=>t.type==='expense').reduce((a,t)=>a+t.amount,0);

  const noDataEl = document.getElementById('pieNoData');
  const hasData  = totalIncome > 0 || totalExpense > 0;
  noDataEl.style.display = hasData ? 'none' : 'block';
  ctx.style.display      = hasData ? 'block' : 'none';

  if (!hasData) { if (budgetPieInstance) { budgetPieInstance.destroy(); budgetPieInstance = null; } return; }

  const c = getChartColors();
  if (budgetPieInstance) { budgetPieInstance.destroy(); budgetPieInstance = null; }

  budgetPieInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['収入', '支出'],
      datasets: [{
        data: [totalIncome, totalExpense],
        backgroundColor: ['rgba(52,211,153,0.85)', 'rgba(248,113,113,0.85)'],
        borderColor:     ['#34D399', '#F87171'],
        borderWidth: 2,
        hoverOffset: 8,
      }]
    },
    options: {
      responsive: true,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: c.textColor, padding: 16, font: { size: 12 } }
        },
        tooltip: {
          backgroundColor: c.tooltipBg,
          titleColor: c.tooltipText,
          bodyColor:  c.tooltipText,
          callbacks: { label: ctx => ` ${formatYen(ctx.parsed)}` }
        }
      }
    }
  });
}

// =============================================
// ToDo
// =============================================
function addTodo() {
  const text = document.getElementById('todoInput').value.trim();
  if (!text) { showToast('タスクを入力してください'); return; }
  const due      = document.getElementById('todoDue').value;
  const priority = document.getElementById('todoPriority').value;
  state.todos.unshift({ id: genId(), text, due: due || null, priority, done: false, createdAt: today() });
  document.getElementById('todoInput').value   = '';
  document.getElementById('todoDue').value     = '';
  document.getElementById('todoPriority').value= 'normal';
  saveState(); renderTodos(); renderDashboard();
  showToast('タスクを追加しました');
}

function toggleTodo(id) {
  const t = state.todos.find(t => t.id === id);
  if (t) { t.done = !t.done; saveState(); renderTodos(); renderDashboard(); }
}

function deleteTodo(id) {
  state.todos = state.todos.filter(t => t.id !== id);
  saveState(); renderTodos(); renderDashboard();
}

function filterTodos(filter, btn) {
  todoFilter = filter;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderTodos();
}

function renderTodos() {
  const total = state.todos.length;
  const done  = state.todos.filter(t => t.done).length;
  const pct   = total ? Math.round(done/total*100) : 0;
  document.getElementById('todoPercent').textContent     = pct + '%';
  document.getElementById('todoProgressBar').style.width = pct + '%';
  document.getElementById('todoCounts').textContent      = `${done} / ${total} タスク完了`;

  let list = state.todos;
  if (todoFilter === 'active') list = list.filter(t => !t.done);
  if (todoFilter === 'done')   list = list.filter(t =>  t.done);

  const el = document.getElementById('todoList');
  if (!list.length) { el.innerHTML = '<div class="empty-state">タスクがありません</div>'; return; }

  el.innerHTML = list.map(t => {
    const dl = t.due ? daysLeft(t.due) : null;
    let dueClass = '', dueText = '';
    if (t.due) {
      dueText = formatDate(t.due);
      if (dl !== null && dl < 0)    { dueClass = 'overdue'; dueText += ' 期限超過'; }
      else if (dl !== null && dl <= 3) { dueClass = 'overdue'; dueText += ` あと${dl}日`; }
    }
    const priBadge = t.priority !== 'normal'
      ? `<span class="priority-badge ${t.priority}">${t.priority==='high'?'優先度高':'優先度低'}</span>` : '';
    return `
      <div class="todo-item ${t.done?'done':''}">
        <div class="todo-check ${t.done?'checked':''}" onclick="toggleTodo('${t.id}')">✓</div>
        <div class="todo-body">
          <div class="todo-text">${esc(t.text)}</div>
          <div class="todo-meta">
            ${t.due ? `<span class="todo-due ${dueClass}">${dueText}</span>` : ''}
            ${priBadge}
          </div>
        </div>
        <button class="btn-icon" onclick="deleteTodo('${t.id}')">✕</button>
      </div>`;
  }).join('');
}

// =============================================
// 学習時間
// =============================================
function addStudySession() {
  const subject = document.getElementById('studySubject').value.trim();
  const hours   = parseInt(document.getElementById('studyHours').value)   || 0;
  const minutes = parseInt(document.getElementById('studyMinutes').value) || 0;
  if (!subject)              { showToast('科目名を入力してください'); return; }
  if (hours === 0 && minutes === 0) { showToast('学習時間を入力してください'); return; }

  state.studySessions.unshift({ id: genId(), subject, minutes: hours*60+minutes, date: today() });
  document.getElementById('studySubject').value  = '';
  document.getElementById('studyHours').value    = '';
  document.getElementById('studyMinutes').value  = '';
  saveState(); renderStudy(); renderStudyChart(); renderDashboard();
  showToast(`${subject} の学習を記録しました`);
}

function deleteStudySession(id) {
  state.studySessions = state.studySessions.filter(s => s.id !== id);
  saveState(); renderStudy(); renderStudyChart(); renderDashboard();
}

function clearStudy() {
  if (!confirm('学習記録をすべて削除しますか？')) return;
  state.studySessions = [];
  saveState(); renderStudy(); renderStudyChart(); renderDashboard();
  showToast('学習記録を削除しました');
}

function renderStudy() {
  const totalMin = state.studySessions.reduce((a,s) => a+s.minutes, 0);
  document.getElementById('totalStudyTime').textContent  = `${Math.floor(totalMin/60)}時間 ${totalMin%60}分`;
  document.getElementById('studySessionCount').textContent = state.studySessions.length + '件';

  // By subject
  const bySubject = {};
  state.studySessions.forEach(s => { bySubject[s.subject] = (bySubject[s.subject]||0) + s.minutes; });
  const subjects = Object.keys(bySubject);
  document.getElementById('studySubjectCount').textContent = subjects.length + '科目';

  // Datalist
  document.getElementById('subjectSuggestions').innerHTML =
    subjects.map(s => `<option value="${esc(s)}">`).join('');

  // Subject bars
  const maxMin = Math.max(...Object.values(bySubject), 1);
  const subEl  = document.getElementById('studyBySubject');
  if (!subjects.length) { subEl.innerHTML = '<div class="empty-state">学習記録がありません</div>'; }
  else {
    subEl.innerHTML = subjects.map((s,i) => {
      const m = bySubject[s];
      return `<div class="subject-row">
        <div class="subject-name">${esc(s)}</div>
        <div class="subject-bar-wrap"><div class="subject-bar sc${i%8}" style="width:${(m/maxMin*100).toFixed(1)}%"></div></div>
        <div class="subject-time">${Math.floor(m/60)}h ${m%60}m</div>
      </div>`;
    }).join('');
  }

  // History
  const listEl = document.getElementById('studyList');
  if (!state.studySessions.length) { listEl.innerHTML = '<div class="empty-state">記録がありません</div>'; return; }
  listEl.innerHTML = state.studySessions.map(s => `
    <div class="tx-item">
      <div class="tx-left">
        <div class="tx-dot study"></div>
        <div>
          <div class="tx-desc">${esc(s.subject)}</div>
          <div class="tx-sub">${formatDate(s.date)}</div>
        </div>
      </div>
      <div class="tx-right">
        <div class="tx-amount study">${Math.floor(s.minutes/60)}h ${s.minutes%60}m</div>
        <button class="btn-icon" onclick="deleteStudySession('${s.id}')">✕</button>
      </div>
    </div>`).join('');
}

// ── Study Chart (科目別棒グラフ) ──────────────
function renderStudyChart() {
  const ctx = document.getElementById('studyBarChart');
  if (!ctx) return;

  const bySubject = {};
  state.studySessions.forEach(s => { bySubject[s.subject] = (bySubject[s.subject]||0) + s.minutes; });
  const subjects = Object.keys(bySubject);

  const noDataEl = document.getElementById('barNoData');
  noDataEl.style.display = subjects.length ? 'none' : 'block';
  ctx.style.display      = subjects.length ? 'block' : 'none';

  if (!subjects.length) { if (studyBarInstance) { studyBarInstance.destroy(); studyBarInstance = null; } return; }

  const barColors = ['#7B7FF7','#34D399','#FBBF24','#F87171','#60A5FA','#F472B6','#A78BFA','#6EE7B7'];
  const c = getChartColors();

  if (studyBarInstance) { studyBarInstance.destroy(); studyBarInstance = null; }

  studyBarInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: subjects,
      datasets: [{
        label: '学習時間 (h)',
        data: subjects.map(s => +(bySubject[s]/60).toFixed(2)),
        backgroundColor: subjects.map((_,i) => barColors[i%8] + 'CC'),
        borderColor:     subjects.map((_,i) => barColors[i%8]),
        borderWidth: 2,
        borderRadius: 8,
        borderSkipped: false,
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: c.tooltipBg,
          titleColor: c.tooltipText,
          bodyColor:  c.tooltipText,
          callbacks: { label: ctx => ` ${ctx.parsed.y}h` }
        }
      },
      scales: {
        x: { grid: { color: c.gridColor }, ticks: { color: c.textColor, font: { size: 12 } } },
        y: { grid: { color: c.gridColor }, ticks: { color: c.textColor, font: { size: 11 }, callback: v => v + 'h' }, beginAtZero: true }
      }
    }
  });
}

// =============================================
// 目標管理
// =============================================
function addGoal() {
  const title = document.getElementById('goalTitle').value.trim();
  if (!title) { showToast('目標を入力してください'); return; }
  const deadline = document.getElementById('goalDeadline').value;
  const category = document.getElementById('goalCategory').value;
  state.goals.push({ id: genId(), title, deadline: deadline||null, category, progress: 0, createdAt: today() });
  document.getElementById('goalTitle').value    = '';
  document.getElementById('goalDeadline').value = '';
  saveState(); renderGoals(); renderDashboard();
  showToast('目標を追加しました');
}

function updateGoalProgress(id, value) {
  const g = state.goals.find(g => g.id === id);
  if (!g) return;
  g.progress = Math.min(100, Math.max(0, parseInt(value)||0));
  saveState();
  const fill  = document.querySelector(`[data-fill="${id}"]`);
  const pctEl = document.querySelector(`[data-pct="${id}"]`);
  const col   = goalColor(g.progress);
  if (fill)  { fill.style.width = g.progress + '%'; fill.style.background = col; }
  if (pctEl) { pctEl.textContent = g.progress + '%'; pctEl.style.color = col; }
  renderDashboard();
}

function deleteGoal(id) {
  state.goals = state.goals.filter(g => g.id !== id);
  saveState(); renderGoals(); renderDashboard();
}

function goalColor(pct) {
  if (pct >= 100) return '#34D399';
  if (pct >= 60)  return '#7B7FF7';
  if (pct >= 30)  return '#FBBF24';
  return '#F87171';
}

const CAT_LABEL = { study:'📚 学習', health:'💪 健康', work:'💼 仕事', personal:'✨ 個人' };

function renderGoals() {
  const el = document.getElementById('goalsList');
  if (!state.goals.length) {
    el.innerHTML = '<div class="card glass"><div class="empty-state">目標を設定してください</div></div>';
    return;
  }
  el.innerHTML = state.goals.map(g => {
    const dl = g.deadline ? daysLeft(g.deadline) : null;
    let dlClass='', dlText='';
    if (g.deadline) {
      dlText = `期限: ${formatDate(g.deadline)}`;
      if (dl !== null && dl < 0)    { dlClass='overdue'; dlText += ' (期限超過)'; }
      else if (dl !== null && dl<=7){ dlClass='soon';    dlText += ` (あと${dl}日)`; }
    }
    const col = goalColor(g.progress);
    return `
      <div class="goal-card glass">
        <div class="goal-header">
          <div class="goal-title-text">${esc(g.title)}</div>
          <span class="goal-cat-badge goal-cat-${g.category}">${CAT_LABEL[g.category]||g.category}</span>
        </div>
        <div class="goal-prog-info">
          <span class="goal-prog-label">進捗</span>
          <span class="goal-prog-pct" data-pct="${g.id}" style="color:${col}">${g.progress}%</span>
        </div>
        <div class="goal-track">
          <div class="goal-fill" data-fill="${g.id}" style="width:${g.progress}%;background:${col}"></div>
        </div>
        <div class="goal-footer">
          <span class="goal-deadline ${dlClass}">${dlText}</span>
          <div class="goal-controls">
            <input type="number" class="progress-input" value="${g.progress}" min="0" max="100"
              oninput="updateGoalProgress('${g.id}',this.value)" />
            <span class="pct-label">%</span>
            <button class="btn-icon" onclick="deleteGoal('${g.id}')">✕</button>
          </div>
        </div>
      </div>`;
  }).join('');
}

// =============================================
// Enter key shortcuts
// =============================================
function initKeyboard() {
  document.getElementById('budgetAmount').addEventListener('keydown', e => { if(e.key==='Enter') addTransaction(); });
  document.getElementById('todoInput')   .addEventListener('keydown', e => { if(e.key==='Enter') addTodo(); });
  document.getElementById('studyMinutes').addEventListener('keydown', e => { if(e.key==='Enter') addStudySession(); });
  document.getElementById('goalTitle')   .addEventListener('keydown', e => { if(e.key==='Enter') addGoal(); });
}

// =============================================
// BOOT
// =============================================
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  loadTheme();
  updateHeader();
  initTabs();
  initKeyboard();
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);

  // Initial renders
  renderDashboard();
  renderBudget();
  renderTodos();
  renderStudy();
  renderGoals();

  // Charts render on first visible tab (dashboard = active)
  // Budget/Study charts will render when their tabs are first opened
});
