/* ============================================================
   SplitSmart – app.js
   Full budget logic, chart rendering, tracker & insights
   ============================================================ */

'use strict';

// ──────────────────────────────────────────────
// CATEGORY DEFINITIONS
// ──────────────────────────────────────────────
const CATEGORY_DEFS = [
  { id: 'savings',     label: 'Savings',          icon: '🏦', color: '#4ade80', description: 'Emergency backup & goals' },
  { id: 'investments', label: 'Investments',       icon: '📈', color: '#7c6aff', description: 'Stocks, MFs, SIPs, crypto' },
  { id: 'essentials',  label: 'Essential Expenses',icon: '🏠', color: '#3ecfcf', description: 'Bills, utilities, subscriptions' },
  { id: 'groceries',   label: 'Groceries',         icon: '🛒', color: '#60a5fa', description: 'Food, household supplies' },
  { id: 'personal',    label: 'Personal Use',      icon: '👤', color: '#a78bfa', description: 'Clothing, hygiene, self-care' },
  { id: 'travel',      label: 'Travel',            icon: '✈️', color: '#fbbf24', description: 'Commute, trips, fuel' },
  { id: 'movies',      label: 'Entertainment',     icon: '🎬', color: '#f472b6', description: 'Movies, dining, fun' },
  { id: 'emergency',   label: 'Emergency Fund',    icon: '🆘', color: '#fb923c', description: 'Unexpected costs buffer' },
];

// Base % allocations per priority & risk profile
const BASE_ALLOCATIONS = {
  savings: {
    conservative: { savings:25, investments:10, essentials:20, groceries:12, personal:8,  travel:5,  movies:5,  emergency:10 },
    moderate:     { savings:20, investments:12, essentials:22, groceries:12, personal:10, travel:6,  movies:6,  emergency:7  },
    aggressive:   { savings:15, investments:20, essentials:20, groceries:10, personal:8,  travel:7,  movies:5,  emergency:5  },
  },
  investments: {
    conservative: { savings:15, investments:20, essentials:22, groceries:12, personal:8,  travel:5,  movies:5,  emergency:8  },
    moderate:     { savings:15, investments:25, essentials:20, groceries:10, personal:8,  travel:7,  movies:5,  emergency:5  },
    aggressive:   { savings:10, investments:35, essentials:18, groceries:10, personal:7,  travel:8,  movies:5,  emergency:3  },
  },
  experiences: {
    conservative: { savings:20, investments:10, essentials:20, groceries:12, personal:10, travel:10, movies:8,  emergency:5  },
    moderate:     { savings:15, investments:10, essentials:20, groceries:10, personal:10, travel:15, movies:10, emergency:5  },
    aggressive:   { savings:10, investments:10, essentials:18, groceries:10, personal:12, travel:18, movies:12, emergency:5  },
  },
  balanced: {
    conservative: { savings:20, investments:15, essentials:22, groceries:12, personal:8,  travel:7,  movies:7,  emergency:8  },
    moderate:     { savings:20, investments:15, essentials:20, groceries:10, personal:10, travel:8,  movies:7,  emergency:5  },
    aggressive:   { savings:15, investments:20, essentials:18, groceries:10, personal:10, travel:10, movies:7,  emergency:5  },
  },
};

// ──────────────────────────────────────────────
// STATE
// ──────────────────────────────────────────────
let state = {
  income: 0,
  rent: 0,
  currency: '₹',
  risk: 'moderate',
  priority: 'savings',
  allocations: {},     // category id → pct
  spentThisMonth: {},  // category id → amount
  donutChart: null,
  barChart: null,
  modalCategory: null,
};

// ──────────────────────────────────────────────
// PAGES
// ──────────────────────────────────────────────
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  document.getElementById('nav-' + name).classList.add('active');

  if (name === 'tracker') renderTracker();
  if (name === 'insights') renderInsights();
}

// ──────────────────────────────────────────────
// THEME
// ──────────────────────────────────────────────
function toggleTheme() {
  const isDark = !document.body.classList.contains('light');
  document.body.classList.toggle('light', isDark);
  document.getElementById('theme-toggle').textContent = isDark ? '☀️' : '🌙';
  localStorage.setItem('ss_theme', isDark ? 'light' : 'dark');
  if (state.donutChart) state.donutChart.update();
  if (state.barChart)   state.barChart.update();
}

// ──────────────────────────────────────────────
// CURRENCY
// ──────────────────────────────────────────────
function updateCurrency() {
  const sym = document.getElementById('currency').value;
  state.currency = sym;
  document.querySelectorAll('.currency-symbol').forEach(el => el.textContent = sym);
  document.getElementById('modal-currency').textContent = sym;
}

function fmt(n) {
  return state.currency + Math.round(n).toLocaleString('en-IN');
}

// ──────────────────────────────────────────────
// PRIORITY CHIPS
// ──────────────────────────────────────────────
function togglePriority(el) {
  document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  state.priority = el.dataset.priority;
}

// ──────────────────────────────────────────────
// GENERATE BUDGET
// ──────────────────────────────────────────────
function generateBudget() {
  const income = parseFloat(document.getElementById('income').value) || 0;
  const rent   = parseFloat(document.getElementById('rent').value)   || 0;
  const risk   = document.getElementById('risk').value;

  if (income <= 0) {
    flashInput('income');
    return;
  }

  state.income   = income;
  state.rent     = rent;
  state.risk     = risk;
  state.currency = document.getElementById('currency').value;
  state.spentThisMonth = {};

  const base = BASE_ALLOCATIONS[state.priority]?.[state.risk]
            || BASE_ALLOCATIONS.balanced.moderate;

  // If rent is specified, lock essentials to at least cover it
  let allocs = { ...base };
  if (rent > 0) {
    const rentPct = Math.round((rent / income) * 100);
    if (rentPct > allocs.essentials) {
      // redistribute — take from savings / personal
      const diff = rentPct - allocs.essentials;
      allocs.essentials = rentPct;
      allocs.savings   = Math.max(5, allocs.savings  - Math.ceil(diff / 2));
      allocs.personal  = Math.max(3, allocs.personal - Math.floor(diff / 2));
    }
  }

  // Normalise so sum = 100
  const total = Object.values(allocs).reduce((a, b) => a + b, 0);
  if (total !== 100) {
    const diff = 100 - total;
    allocs.savings = Math.max(0, allocs.savings + diff);
  }

  state.allocations = allocs;
  updateCurrency();
  renderResults();

  document.getElementById('results-section').classList.remove('hidden');
  document.getElementById('results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function flashInput(id) {
  const el = document.getElementById(id);
  el.style.borderColor = '#ff6b78';
  el.style.boxShadow   = '0 0 0 3px rgba(255,107,120,0.22)';
  el.focus();
  setTimeout(() => { el.style.borderColor = ''; el.style.boxShadow = ''; }, 1800);
}

// ──────────────────────────────────────────────
// RENDER RESULTS
// ──────────────────────────────────────────────
function renderResults() {
  renderSummary();
  renderCharts();
  renderAlerts();
  renderCategoryCards();
  renderRecommendations();
}

function renderSummary() {
  const income = state.income;
  const totalPct = Object.values(state.allocations).reduce((a,b)=>a+b,0);
  const allocated = (totalPct / 100) * income;
  const remaining = income - allocated;
  const savingsPct = state.allocations.savings + state.allocations.emergency;

  document.getElementById('stat-income').textContent     = fmt(income);
  document.getElementById('stat-allocated').textContent  = fmt(allocated);
  document.getElementById('stat-remaining').textContent  = fmt(remaining);
  document.getElementById('stat-savings-rate').textContent = savingsPct + '%';
  document.getElementById('donut-savings-pct').textContent = savingsPct + '%';
}

// ──────────────────────────────────────────────
// CHARTS
// ──────────────────────────────────────────────
function renderCharts() {
  const cats  = CATEGORY_DEFS;
  const labels = cats.map(c => c.label);
  const colors = cats.map(c => c.color);
  const amounts = cats.map(c => Math.round((state.allocations[c.id] / 100) * state.income));

  const isDark = !document.body.classList.contains('light');
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
  const tickColor = isDark ? '#9ba3c4' : '#5c6380';

  // Donut
  if (state.donutChart) state.donutChart.destroy();
  const dCtx = document.getElementById('donut-chart').getContext('2d');
  state.donutChart = new Chart(dCtx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: amounts,
        backgroundColor: colors.map(c => c + 'cc'),
        borderColor: colors,
        borderWidth: 2,
        hoverBorderWidth: 3,
        hoverOffset: 6,
      }]
    },
    options: {
      cutout: '68%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.label}: ${fmt(ctx.raw)} (${state.allocations[cats[ctx.dataIndex].id]}%)`
          }
        }
      },
      animation: { animateRotate: true, duration: 900 }
    }
  });

  // Bar
  if (state.barChart) state.barChart.destroy();
  const bCtx = document.getElementById('bar-chart').getContext('2d');
  state.barChart = new Chart(bCtx, {
    type: 'bar',
    data: {
      labels: cats.map(c => c.icon + ' ' + c.label.split(' ')[0]),
      datasets: [{
        label: 'Budget',
        data: amounts,
        backgroundColor: colors.map(c => c + 'bb'),
        borderColor: colors,
        borderWidth: 1.5,
        borderRadius: 8,
        borderSkipped: false,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { display: false }, tooltip: {
        callbacks: { label: ctx => ` ${fmt(ctx.raw)}` }
      }},
      scales: {
        x: { grid: { color: gridColor }, ticks: { color: tickColor, font: { size: 11 } } },
        y: { grid: { color: gridColor }, ticks: { color: tickColor, callback: v => state.currency + v.toLocaleString('en-IN') } }
      }
    }
  });
}

// ──────────────────────────────────────────────
// ALERTS
// ──────────────────────────────────────────────
function renderAlerts() {
  const bar = document.getElementById('alert-bar');
  const msgs = [];

  const income = state.income;
  const rent   = state.rent;
  const essentialsPct = state.allocations.essentials || 0;
  const essentialAmt  = (essentialsPct / 100) * income;

  if (rent > 0 && rent > essentialAmt * 0.8) {
    msgs.push(`⚠️ Your rent/EMI (${fmt(rent)}) consumes ${Math.round((rent/income)*100)}% of income — above the recommended 30%.`);
  }
  if (state.allocations.savings < 15) {
    msgs.push(`⚠️ Savings at ${state.allocations.savings}% — financial advisors recommend at least 15–20%.`);
  }
  if ((state.allocations.movies + state.allocations.travel) > 20) {
    msgs.push(`⚠️ Entertainment + Travel is ${state.allocations.movies + state.allocations.travel}% — consider trimming to below 20%.`);
  }
  if (income < 30000) {
    msgs.push(`💡 For lower incomes, prioritise emergency fund before investments.`);
  }

  if (msgs.length) {
    bar.innerHTML = '<span>🚨</span><div>' + msgs.join('<br/>') + '</div>';
    bar.classList.remove('hidden');
  } else {
    bar.classList.add('hidden');
  }
}

// ──────────────────────────────────────────────
// CATEGORY CARDS
// ──────────────────────────────────────────────
function renderCategoryCards() {
  const grid = document.getElementById('categories-grid');
  grid.innerHTML = '';

  CATEGORY_DEFS.forEach(cat => {
    const pct   = state.allocations[cat.id] || 0;
    const amt   = Math.round((pct / 100) * state.income);
    const spent = state.spentThisMonth[cat.id] || 0;
    const spentPct = amt > 0 ? Math.min(100, Math.round((spent / amt) * 100)) : 0;
    const isOver = spent > amt;

    const card = document.createElement('div');
    card.className = 'cat-card' + (isOver ? ' over-budget' : '');
    card.id = 'cat-card-' + cat.id;
    card.style.setProperty('--cat-color', cat.color);

    card.innerHTML = `
      <div class="cat-header">
        <div class="cat-label">
          <span class="cat-icon">${cat.icon}</span>
          <div>
            <div>${cat.label}</div>
            <div style="font-size:0.72rem;color:var(--text-muted);font-weight:400">${cat.description}</div>
          </div>
        </div>
        <div class="cat-amounts">
          <div class="cat-amount-main" id="amt-${cat.id}">${fmt(amt)}</div>
          <div class="cat-amount-pct" id="pct-${cat.id}">${pct}% of income</div>
        </div>
      </div>

      <div class="progress-track">
        <div class="progress-fill" id="prog-${cat.id}" style="width:${spentPct}%"></div>
      </div>

      <div class="cat-spent-row">
        <span>Spent so far</span>
        <span class="spent-amount ${isOver ? 'spent-over' : ''}" id="spent-label-${cat.id}">
          ${spent > 0 ? fmt(spent) + (isOver ? ' 🔴 Over!' : '') : 'Not logged'}
        </span>
      </div>

      <div class="cat-slider-row">
        <input type="range" class="cat-slider" id="slider-${cat.id}"
               min="0" max="60" value="${pct}"
               oninput="adjustAllocation('${cat.id}', this.value)"
               style="--cat-color:${cat.color}" />
        <span class="cat-pct-tag" id="tag-${cat.id}">${pct}%</span>
      </div>

      <button class="cat-log-btn" onclick="openSpendModal('${cat.id}')">
        + Log spending for this category
      </button>
    `;

    grid.appendChild(card);
  });
}

// ──────────────────────────────────────────────
// SLIDER ADJUSTMENT
// ──────────────────────────────────────────────
function adjustAllocation(catId, newPct) {
  newPct = parseInt(newPct);
  const oldPct = state.allocations[catId];
  const diff = newPct - oldPct;

  if (diff === 0) return;

  // Find category with most slack to absorb the diff
  const others = Object.keys(state.allocations).filter(k => k !== catId);
  let remaining = diff;

  if (diff > 0) {
    // Reduce from the largest other category first
    others.sort((a, b) => state.allocations[b] - state.allocations[a]);
    for (const key of others) {
      if (remaining <= 0) break;
      const reduce = Math.min(remaining, Math.max(0, state.allocations[key] - 1));
      state.allocations[key] -= reduce;
      remaining -= reduce;
    }
  } else {
    // Increase the savings first, then investments
    const preferred = ['savings', 'essentials', 'groceries'];
    for (const key of [...preferred, ...others]) {
      if (remaining >= 0) break;
      const add = Math.min(-remaining, 60 - (state.allocations[key] || 0));
      state.allocations[key] += add;
      remaining += add;
    }
  }

  state.allocations[catId] = newPct;

  // Re-render summary & cards & charts (lightweight)
  renderSummary();
  updateCategoryAmounts();
  renderCharts();
  renderAlerts();
  renderRecommendations();
}

function updateCategoryAmounts() {
  CATEGORY_DEFS.forEach(cat => {
    const pct = state.allocations[cat.id] || 0;
    const amt = Math.round((pct / 100) * state.income);
    const spent = state.spentThisMonth[cat.id] || 0;
    const spentPct = amt > 0 ? Math.min(100, Math.round((spent / amt) * 100)) : 0;
    const isOver = spent > amt;

    const amtEl    = document.getElementById('amt-' + cat.id);
    const pctEl    = document.getElementById('pct-' + cat.id);
    const progEl   = document.getElementById('prog-' + cat.id);
    const tagEl    = document.getElementById('tag-' + cat.id);
    const sliderEl = document.getElementById('slider-' + cat.id);
    const spentLbl = document.getElementById('spent-label-' + cat.id);
    const cardEl   = document.getElementById('cat-card-' + cat.id);

    if (amtEl)    amtEl.textContent = fmt(amt);
    if (pctEl)    pctEl.textContent = pct + '% of income';
    if (progEl)   progEl.style.width = spentPct + '%';
    if (tagEl)    tagEl.textContent = pct + '%';
    if (sliderEl) sliderEl.value = pct;
    if (spentLbl) {
      spentLbl.textContent = spent > 0 ? fmt(spent) + (isOver ? ' 🔴 Over!' : '') : 'Not logged';
      spentLbl.className   = 'spent-amount' + (isOver ? ' spent-over' : '');
    }
    if (cardEl) {
      cardEl.classList.toggle('over-budget', isOver);
    }
  });
}

// ──────────────────────────────────────────────
// RECOMMENDATIONS
// ──────────────────────────────────────────────
function renderRecommendations() {
  const income = state.income;
  const risk   = state.risk;
  const allocs = state.allocations;
  const recs   = [];

  // Income-based investment suggestion
  if (income >= 100000) {
    recs.push({ type: 'invest', icon: '📊', title: 'Portfolio Suggestion (High Income)',
      text: risk === 'aggressive'
        ? 'Consider: 60% Equity MF, 20% Index Funds, 10% ELSS (tax saving), 10% US ETFs'
        : risk === 'moderate'
        ? 'Consider: 40% Equity MF, 30% Debt Funds, 20% PPF/NPS, 10% Gold ETF'
        : 'Consider: 50% FD/RD, 30% Debt Funds, 15% PPF, 5% Liquid Fund' });
  } else if (income >= 50000) {
    recs.push({ type: 'invest', icon: '📊', title: 'Portfolio Suggestion',
      text: risk === 'aggressive'
        ? 'Consider: SIP in Nifty50 Index Fund (40%), Mid-cap MF (30%), ELSS (20%), PPF (10%)'
        : risk === 'moderate'
        ? 'Consider: SIP in Balanced Advantage Fund (40%), PPF (30%), RD (20%), Liquid Fund (10%)'
        : 'Consider: RD (50%), PPF (30%), Liquid/Debt Fund (20%) — safe and steady.' });
  } else {
    recs.push({ type: 'invest', icon: '📊', title: 'Starter Investment Plan',
      text: 'Start with ₹500/month SIP in a Nifty Index Fund. Build 3-month emergency fund first, then invest consistently.' });
  }

  // Savings rate
  const savingsAmt = Math.round((allocs.savings / 100) * income);
  const yearlyGoal = savingsAmt * 12;
  recs.push({ type: 'good', icon: '🎯', title: 'Annual Savings Target',
    text: `At ${allocs.savings}% savings rate, you'll accumulate ${fmt(yearlyGoal)} this year. In 5 years: ${fmt(yearlyGoal * 5)} (without interest).` });

  // Emergency fund advice
  const emergencyAmt = Math.round((allocs.emergency / 100) * income);
  const targetEmergency = income * 6; // 6-month fund
  const monthsToTarget = emergencyAmt > 0 ? Math.ceil(targetEmergency / emergencyAmt) : '—';
  recs.push({ type: 'tip', icon: '🆘', title: 'Emergency Fund Goal',
    text: `Your target is ${fmt(targetEmergency)} (6 months of income). At ${fmt(emergencyAmt)}/month, you'll reach it in ~${monthsToTarget} months.` });

  // Fun spending limits
  const funAmt = Math.round(((allocs.movies + allocs.travel) / 100) * income);
  recs.push({ type: 'warn', icon: '🎉', title: 'Fun Spending Budget',
    text: `Movies + Travel combined = ${fmt(funAmt)}/month. Suggested cap: ${fmt(income * 0.15)}. ${funAmt > income * 0.15 ? 'Consider trimming slightly.' : 'You\'re within safe range!'}` });

  // Grocery tips
  if (allocs.groceries > 15) {
    recs.push({ type: 'tip', icon: '🛒', title: 'Groceries Tip',
      text: 'Your grocery allocation is high. Try meal planning, buying in bulk, or using cashback apps to reduce costs.' });
  }

  const container = document.getElementById('rec-content');
  container.innerHTML = recs.map(r => `
    <div class="rec-item rec-${r.type}">
      <span class="rec-icon">${r.icon}</span>
      <strong>${r.title}</strong>
      ${r.text}
    </div>
  `).join('');
}

// ──────────────────────────────────────────────
// SPEND MODAL
// ──────────────────────────────────────────────
function openSpendModal(catId) {
  const cat = CATEGORY_DEFS.find(c => c.id === catId);
  if (!cat) return;
  state.modalCategory = catId;

  const budget = Math.round((state.allocations[catId] / 100) * state.income);
  const spent  = state.spentThisMonth[catId] || 0;

  document.getElementById('modal-title').textContent = cat.icon + ' Log: ' + cat.label;
  document.getElementById('modal-sub').textContent =
    `Budget: ${fmt(budget)} | Spent so far: ${fmt(spent)} | Remaining: ${fmt(Math.max(0, budget - spent))}`;
  document.getElementById('modal-amount').value = '';
  document.getElementById('modal-note').value   = '';
  document.getElementById('modal-currency').textContent = state.currency;
  document.getElementById('spend-modal').classList.remove('hidden');
}

function logSpend() {
  const amount = parseFloat(document.getElementById('modal-amount').value) || 0;
  if (amount <= 0) return;

  const catId = state.modalCategory;
  state.spentThisMonth[catId] = (state.spentThisMonth[catId] || 0) + amount;

  closeSpendModal();
  updateCategoryAmounts();
  renderAlerts();
}

function closeSpendModal() {
  document.getElementById('spend-modal').classList.add('hidden');
  state.modalCategory = null;
}

function closeModal(e) {
  if (e.target.id === 'spend-modal') closeSpendModal();
}

// ──────────────────────────────────────────────
// SAVE MONTH
// ──────────────────────────────────────────────
function saveMonth() {
  const now  = new Date();
  const key  = `ss_month_${now.getFullYear()}_${now.getMonth() + 1}`;
  const data = {
    year: now.getFullYear(),
    month: now.getMonth(),
    income: state.income,
    rent:   state.rent,
    currency: state.currency,
    risk: state.risk,
    priority: state.priority,
    allocations: { ...state.allocations },
    spent: { ...state.spentThisMonth },
    savedAt: now.toISOString(),
  };

  const existing = JSON.parse(localStorage.getItem('ss_months') || '[]');
  const idx = existing.findIndex(m => m.year === data.year && m.month === data.month);
  if (idx >= 0) existing[idx] = data; else existing.push(data);
  localStorage.setItem('ss_months', JSON.stringify(existing));

  showSaveToast('✅ Month saved! View it in the Tracker tab.');
}

function showSaveToast(msg) {
  let toast = document.getElementById('ss-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'ss-toast';
    Object.assign(toast.style, {
      position: 'fixed', bottom: '2rem', left: '50%', transform: 'translateX(-50%)',
      background: 'linear-gradient(135deg, #4ade80, #3ecfcf)',
      color: '#0d0f18', fontWeight: '600', fontSize: '0.9rem',
      padding: '0.75rem 1.5rem', borderRadius: '50px',
      boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
      zIndex: '999', whiteSpace: 'nowrap',
      transition: 'opacity 0.4s ease', opacity: '0'
    });
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.style.opacity = '1';
  setTimeout(() => toast.style.opacity = '0', 3000);
}

// ──────────────────────────────────────────────
// TRACKER PAGE
// ──────────────────────────────────────────────
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function renderTracker() {
  const months = JSON.parse(localStorage.getItem('ss_months') || '[]');
  const container = document.getElementById('tracker-content');

  if (!months.length) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">📭</span>
        <p>No saved budgets yet. Generate a budget on the Planner tab first, then save it.</p>
        <button class="btn-primary" style="display:inline-flex;width:auto" onclick="showPage('planner')">Go to Planner →</button>
      </div>`;
    return;
  }

  // Sort newest first
  const sorted = [...months].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    return b.month - a.month;
  });

  container.innerHTML = sorted.map((m, i) => {
    const currency = m.currency || '₹';
    const fmtM = n => currency + Math.round(n).toLocaleString('en-IN');
    const totalSpent = Object.values(m.spent || {}).reduce((a, b) => a + b, 0);
    const allocated  = Object.values(m.allocations).reduce((a, b) => a + b, 0) / 100 * m.income;

    const rows = CATEGORY_DEFS.map(cat => {
      const budget = Math.round((m.allocations[cat.id] || 0) / 100 * m.income);
      const spent  = m.spent?.[cat.id] || 0;
      const pct    = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
      const isOver = spent > budget;
      return `
        <div class="month-cat-row">
          <span class="mcat-icon">${cat.icon}</span>
          <span class="mcat-name">${cat.label}</span>
          <div class="mcat-bar-wrap">
            <div class="mcat-bar-track">
              <div class="mcat-bar-fill ${isOver ? 'over' : ''}" style="width:${pct}%;background:${cat.color}"></div>
            </div>
          </div>
          <span class="mcat-budget">${fmtM(budget)}</span>
          <span class="mcat-spent ${isOver ? 'spent-over' : ''}">${spent > 0 ? fmtM(spent) : '—'}</span>
        </div>`;
    }).join('');

    return `
      <div class="month-card">
        <div class="month-card-header" onclick="toggleMonthCard(${i})">
          <div>
            <div class="month-title">${MONTHS[m.month]} ${m.year}</div>
            <div class="month-meta">Income: ${fmtM(m.income)} · Allocated: ${fmtM(allocated)} · Spent: ${fmtM(totalSpent)}</div>
          </div>
          <span class="month-chevron" id="chevron-${i}">▶</span>
        </div>
        <div class="month-body" id="mbody-${i}">
          <div style="display:flex;gap:0.5rem;font-size:0.75rem;color:var(--text-muted);margin-bottom:0.5rem;padding:0 1.5rem 0 2.5rem">
            <span style="flex:1">Category</span>
            <span style="flex:2">Progress</span>
            <span style="width:90px;text-align:right">Budget</span>
            <span style="width:90px;text-align:right">Spent</span>
          </div>
          ${rows}
        </div>
      </div>`;
  }).join('');
}

function toggleMonthCard(i) {
  const body    = document.getElementById('mbody-' + i);
  const chevron = document.getElementById('chevron-' + i);
  const isOpen  = body.classList.contains('open');
  body.classList.toggle('open', !isOpen);
  chevron.classList.toggle('open', !isOpen);
}

// ──────────────────────────────────────────────
// INSIGHTS PAGE
// ──────────────────────────────────────────────
let insightsLineChart = null;
let insightsDoughnut  = null;

function renderInsights() {
  const months = JSON.parse(localStorage.getItem('ss_months') || '[]');
  const container = document.getElementById('insights-content');

  if (months.length < 1) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🔍</span>
        <p>Start saving monthly budgets to see your spending trends and insights here.</p>
        <button class="btn-primary" style="display:inline-flex;width:auto" onclick="showPage('planner')">Get Started →</button>
      </div>`;
    return;
  }

  const sorted = [...months].sort((a,b) => a.year - b.year || a.month - b.month);
  const labels = sorted.map(m => MONTHS[m.month] + ' ' + m.year);
  const incomes = sorted.map(m => m.income);
  const totalSpent = sorted.map(m => Object.values(m.spent || {}).reduce((a,b)=>a+b,0));
  const savingsArr = sorted.map(m => Math.round((m.allocations.savings / 100) * m.income));

  const isDark = !document.body.classList.contains('light');
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
  const tickColor = isDark ? '#9ba3c4' : '#5c6380';
  const cur = sorted[sorted.length - 1]?.currency || '₹';

  // Health score
  const latestMonth = sorted[sorted.length - 1];
  const savingsRate = latestMonth.allocations.savings;
  const spentTotal  = Object.values(latestMonth.spent || {}).reduce((a,b)=>a+b,0);
  const budgetTotal = Object.values(latestMonth.allocations).reduce((a,b)=>a+b,0) / 100 * latestMonth.income;
  const spendRatio  = budgetTotal > 0 ? spentTotal / budgetTotal : 0;

  let score = 70;
  if (savingsRate >= 20) score += 15;
  else if (savingsRate >= 10) score += 7;
  if (spendRatio < 0.8) score += 10;
  else if (spendRatio > 1) score -= 15;
  if (latestMonth.allocations.emergency >= 5) score += 5;
  score = Math.max(10, Math.min(100, score));

  const scoreColor = score >= 80 ? '#4ade80' : score >= 60 ? '#fbbf24' : '#ff6b78';
  const scoreLabel = score >= 80 ? 'Excellent 🏆' : score >= 60 ? 'Good 👍' : 'Needs Work 💪';

  container.innerHTML = `
    <div class="charts-row" style="margin-bottom:1.5rem">
      <div class="glass-card" style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:0.5rem">
        <div style="font-size:0.82rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.06em;font-weight:500">Financial Health Score</div>
        <div style="font-family:'Outfit',sans-serif;font-size:4rem;font-weight:800;color:${scoreColor};line-height:1">${score}</div>
        <div style="font-size:1rem;font-weight:600;color:${scoreColor}">${scoreLabel}</div>
        <div style="font-size:0.82rem;color:var(--text-muted);max-width:200px;margin-top:0.25rem">Based on savings rate, spending ratio, and emergency fund allocation.</div>
        <div style="width:100%;background:rgba(255,255,255,0.08);border-radius:50px;height:10px;margin-top:0.5rem;overflow:hidden">
          <div style="height:100%;border-radius:50px;background:${scoreColor};width:${score}%;transition:width 1s ease"></div>
        </div>
      </div>

      <div class="glass-card">
        <h3 class="card-title">Savings vs Spending Trend</h3>
        <canvas id="insights-line-chart" style="max-height:220px"></canvas>
      </div>
    </div>

    <div class="glass-card insights-chart-wrap">
      <h3 class="card-title">Latest Month – Allocation Breakdown (${MONTHS[latestMonth.month]} ${latestMonth.year})</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;align-items:center">
        <canvas id="insights-doughnut" style="max-height:240px"></canvas>
        <div>
          ${CATEGORY_DEFS.map(c => {
            const amt = Math.round((latestMonth.allocations[c.id]||0)/100*latestMonth.income);
            return `<div style="display:flex;align-items:center;gap:0.6rem;margin-bottom:0.55rem">
              <span style="font-size:1rem">${c.icon}</span>
              <div style="flex:1">
                <div style="display:flex;justify-content:space-between;font-size:0.82rem;font-weight:500;color:var(--text-primary)">${c.label}<span>${cur}${amt.toLocaleString('en-IN')}</span></div>
                <div style="background:rgba(255,255,255,0.07);border-radius:50px;height:5px;overflow:hidden;margin-top:3px">
                  <div style="height:100%;border-radius:50px;background:${c.color};width:${latestMonth.allocations[c.id]||0}%"></div>
                </div>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>
    </div>
  `;

  // Line chart
  if (insightsLineChart) insightsLineChart.destroy();
  const lCtx = document.getElementById('insights-line-chart').getContext('2d');
  insightsLineChart = new Chart(lCtx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Income', data: incomes, borderColor: '#7c6aff', backgroundColor: 'rgba(124,106,255,0.1)', fill: true, tension: 0.4, pointRadius: 5 },
        { label: 'Spent', data: totalSpent, borderColor: '#ff7eb3', backgroundColor: 'rgba(255,126,179,0.08)', fill: true, tension: 0.4, pointRadius: 5 },
        { label: 'Savings Budget', data: savingsArr, borderColor: '#4ade80', backgroundColor: 'rgba(74,222,128,0.08)', fill: true, tension: 0.4, pointRadius: 5 },
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: true,
      plugins: { legend: { labels: { color: tickColor, font: { size: 11 } } } },
      scales: {
        x: { grid: { color: gridColor }, ticks: { color: tickColor } },
        y: { grid: { color: gridColor }, ticks: { color: tickColor, callback: v => cur + v.toLocaleString('en-IN') } }
      }
    }
  });

  // Doughnut
  if (insightsDoughnut) insightsDoughnut.destroy();
  const dCtx2 = document.getElementById('insights-doughnut').getContext('2d');
  insightsDoughnut = new Chart(dCtx2, {
    type: 'doughnut',
    data: {
      labels: CATEGORY_DEFS.map(c => c.label),
      datasets: [{
        data: CATEGORY_DEFS.map(c => Math.round((latestMonth.allocations[c.id]||0)/100*latestMonth.income)),
        backgroundColor: CATEGORY_DEFS.map(c => c.color + 'bb'),
        borderColor: CATEGORY_DEFS.map(c => c.color),
        borderWidth: 2,
      }]
    },
    options: {
      cutout: '60%',
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${cur}${ctx.raw.toLocaleString('en-IN')}` } } }
    }
  });
}

// ──────────────────────────────────────────────
// INIT
// ──────────────────────────────────────────────
(function init() {
  // Restore theme
  const savedTheme = localStorage.getItem('ss_theme');
  if (savedTheme === 'light') {
    document.body.classList.add('light');
    document.getElementById('theme-toggle').textContent = '☀️';
  }

  // Demo auto-fill (remove for production)
  // document.getElementById('income').value = 75000;
  // document.getElementById('rent').value = 18000;
})();
