'use strict';

/* ================================================================
   CONFIGURATION
   ================================================================ */
// Works locally (http://localhost:3000) and in production (https://your-app.onrender.com)
// without any code change, because the backend serves this file.
const API_BASE = window.location.origin;

/* ================================================================
   FACTORY PATTERN — builds a clean expense payload from raw form data
   ================================================================ */
const ExpenseFactory = {
  create(raw, idempotencyKey, force = false) {
    const payload = {
      amount:          Math.round((parseFloat(raw.amount) + Number.EPSILON) * 100) / 100,
      category:        raw.category.trim().toLowerCase(),
      description:     raw.description.trim(),   // stored exactly as the user typed it
      date:            raw.date,
      idempotency_key: idempotencyKey
    };
    if (force) payload.force = true;
    return payload;
  }
};

/* ================================================================
   STRATEGY PATTERN — sorting configurations
   ================================================================ */
const SortStrategy = {
  date_desc: { apiParam: 'date_desc', label: 'Newest First', icon: '↓' },
  date_asc:  { apiParam: 'date_asc',  label: 'Oldest First', icon: '↑' }
};

/* ================================================================
   APPLICATION STATE
   ================================================================ */
const state = {
  currentPage:      1,
  currentSort:      'date_desc',
  currentCategory:  'all',
  currentExpenseId: null,
  idempotencyKey:   null
};

/* ================================================================
   UTILITIES
   ================================================================ */
function toCamelCase(str) {
  if (!str) return '';
  const words = str.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return words.map((w, i) => i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)).join('');
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatTime(dateStr) {
  const d = new Date(dateStr);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatAmount(n) {
  return `₹${parseFloat(n).toFixed(2)}`;
}

function truncateText(str, maxLen = 60) {
  return str.length > maxLen ? str.slice(0, maxLen) + '…' : str;
}

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function hasSpecialChars(str) {
  return /[^a-zA-Z0-9\s]/.test(str);
}

function getSpecialChars(str) {
  return [...new Set((str.match(/[^a-zA-Z0-9\s]/g) || []))].join('');
}

/* ================================================================
   API LAYER
   ================================================================ */
const API = {
  async getExpenses({ page = 1, sort = 'date_desc', category = 'all' } = {}) {
    const params = new URLSearchParams({ page, limit: 10, sort });
    if (category && category !== 'all') params.set('category', category);
    const res = await fetch(`${API_BASE}/expenses?${params}`);
    if (!res.ok) throw new Error('Failed to load expenses.');
    return res.json();
  },

  async createExpense(payload) {
    const res = await fetch(`${API_BASE}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return { status: res.status, data: await res.json() };
  },

  async deleteExpense(id) {
    const res = await fetch(`${API_BASE}/expenses/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete expense.');
    return res.json();
  },

  async getActiveCategories() {
    const res = await fetch(`${API_BASE}/categories`);
    if (!res.ok) throw new Error('Failed to load categories.');
    return res.json();
  },

  async getInactiveCategories() {
    const res = await fetch(`${API_BASE}/categories/empty`);
    if (!res.ok) throw new Error('Failed to load empty categories.');
    return res.json();
  },

  async deleteCategory(type) {
    const res = await fetch(`${API_BASE}/categories/${encodeURIComponent(type)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete category.');
    return data;
  }
};

/* ================================================================
   CONFIRM MODAL — returns Promise<boolean>
   ================================================================ */
function showConfirm(title, message, okLabel = 'Confirm', cancelLabel = 'Cancel') {
  return new Promise(resolve => {
    const overlay  = document.getElementById('confirmModal');
    const titleEl  = document.getElementById('confirmTitle');
    const msgEl    = document.getElementById('confirmMessage');
    const okBtn    = document.getElementById('confirmOkBtn');
    const cancelBtn= document.getElementById('confirmCancelBtn');

    titleEl.textContent  = title;
    msgEl.textContent    = message;
    okBtn.textContent    = okLabel;
    cancelBtn.textContent= cancelLabel;
    overlay.classList.remove('hidden');

    const close = (result) => {
      overlay.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      overlay.removeEventListener('click', onOverlay);
      resolve(result);
    };

    const onOk      = () => close(true);
    const onCancel  = () => close(false);
    const onOverlay = (e) => { if (e.target === overlay) close(false); };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    overlay.addEventListener('click', onOverlay);
  });
}

/* ================================================================
   TOAST NOTIFICATIONS
   ================================================================ */
let toastTimer = null;

function showToast(message, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = `toast toast-${type} show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), type === 'error' ? 4500 : 3000);
}

/* ================================================================
   TABLE RENDERING
   ================================================================ */
function renderExpenses(expenses) {
  const tbody = document.getElementById('expensesBody');
  tbody.innerHTML = '';

  if (!expenses.length) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="5" class="empty-state">No expenses found. Click "+ Add Expense" to get started.</td>`;
    tbody.appendChild(tr);
    return;
  }

  expenses.forEach(exp => {
    const tr = document.createElement('tr');
    tr.className = 'expense-row';
    tr.innerHTML = `
      <td>${formatDate(exp.date)}</td>
      <td>${formatTime(exp.date)}</td>
      <td><span class="category-badge">${toCamelCase(exp.category)}</span></td>
      <td class="amount-cell">${formatAmount(exp.amount)}</td>
      <td class="desc-cell" title="${escapeHtml(exp.description)}">${escapeHtml(truncateText(exp.description))}</td>
    `;
    tr.addEventListener('click', () => openExpenseDetail(exp));
    tbody.appendChild(tr);
  });
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.appendChild(document.createTextNode(str));
  return d.innerHTML;
}

function renderPagination(total, totalPages, currentPage) {
  const container = document.getElementById('pagination');
  container.innerHTML = '';
  if (totalPages <= 1) return;

  const makeBtn = (label, page, disabled, active) => {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.className   = `page-btn${active ? ' active' : ''}`;
    btn.disabled    = disabled;
    if (!disabled) {
      btn.addEventListener('click', () => {
        state.currentPage = page;
        loadExpenses();
      });
    }
    return btn;
  };

  container.appendChild(makeBtn('«', 1, currentPage === 1, false));
  container.appendChild(makeBtn('‹', currentPage - 1, currentPage === 1, false));

  const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const end   = Math.min(totalPages, start + 4);
  for (let i = start; i <= end; i++) {
    container.appendChild(makeBtn(i, i, false, i === currentPage));
  }

  container.appendChild(makeBtn('›', currentPage + 1, currentPage === totalPages, false));
  container.appendChild(makeBtn('»', totalPages, currentPage === totalPages, false));

  const info = document.createElement('span');
  info.className   = 'page-info';
  info.textContent = `Page ${currentPage} of ${totalPages} · ${total} records`;
  container.appendChild(info);
}

/* ================================================================
   LOAD EXPENSES
   ================================================================ */
async function loadExpenses() {
  const loader = document.getElementById('tableLoader');
  loader.classList.remove('hidden');
  try {
    const data = await API.getExpenses({
      page:     state.currentPage,
      sort:     state.currentSort,
      category: state.currentCategory
    });
    renderExpenses(data.expenses);
    renderPagination(data.total, data.totalPages, data.page);
    document.getElementById('totalAmount').textContent = formatAmount(data.totalAmount);
    document.getElementById('expenseCount').textContent = data.total;
  } catch {
    showToast('Failed to load expenses. Is the server running?', 'error');
  } finally {
    loader.classList.add('hidden');
  }
}

/* ================================================================
   LOAD & SYNC CATEGORIES
   ================================================================ */
async function loadCategories() {
  try {
    const { categories } = await API.getActiveCategories();
    syncCategoryDropdowns(categories);
  } catch {
    // silent — table still works
  }
}

function syncCategoryDropdowns(categories) {
  // Filter bar dropdown
  const filterSel   = document.getElementById('categoryFilter');
  const savedFilter = filterSel.value;
  filterSel.innerHTML = '<option value="all">All Categories</option>';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value       = cat.type;
    opt.textContent = toCamelCase(cat.type);
    if (cat.type === savedFilter) opt.selected = true;
    filterSel.appendChild(opt);
  });

  // Add-expense existing-category dropdown
  const existSel    = document.getElementById('existingCategorySelect');
  const savedExist  = existSel.value;
  existSel.innerHTML = '<option value="">— Select a category —</option>';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value       = cat.type;
    opt.textContent = toCamelCase(cat.type);
    if (cat.type === savedExist) opt.selected = true;
    existSel.appendChild(opt);
  });
}

/* ================================================================
   ADD EXPENSE MODAL
   ================================================================ */
function openAddExpenseModal() {
  state.idempotencyKey = generateUUID();

  // Reset form
  document.getElementById('expenseForm').reset();
  document.getElementById('newCategoryWrap').classList.add('hidden');
  document.getElementById('existingCategoryWrap').classList.remove('hidden');
  document.getElementById('customDateWrap').classList.add('hidden');

  // If no categories yet, default to new category input
  const existSel = document.getElementById('existingCategorySelect');
  if (existSel.options.length <= 1) {
    document.querySelector('input[name="categoryType"][value="new"]').checked = true;
    existSel.closest('#existingCategoryWrap').classList.add('hidden');
    document.getElementById('newCategoryWrap').classList.remove('hidden');
  }

  document.getElementById('addExpenseModal').classList.remove('hidden');
}

function closeAddExpenseModal() {
  document.getElementById('addExpenseModal').classList.add('hidden');
  state.idempotencyKey = null;
}

/* ================================================================
   EXPENSE FORM SUBMISSION
   ================================================================ */
async function handleExpenseSubmit(force = false) {
  // --- Gather category ---
  const categoryTypeRadio = document.querySelector('input[name="categoryType"]:checked');
  const categoryType = categoryTypeRadio ? categoryTypeRadio.value : 'existing';
  let category = '';

  if (categoryType === 'existing') {
    category = document.getElementById('existingCategorySelect').value;
    if (!category) { showToast('Please select a category.', 'error'); return; }
  } else {
    category = document.getElementById('newCategoryInput').value.trim();
    if (!category) { showToast('Please enter a category name.', 'error'); return; }

    // Special-character confirmation (only on first attempt, not when force=true)
    if (!force && hasSpecialChars(category)) {
      const specials = getSpecialChars(category);
      const ok = await showConfirm(
        'Special Characters Detected',
        `The category name contains special characters: "${specials}".\n\nDo you want to proceed with this category name?`,
        'Yes, Proceed',
        'Go Back'
      );
      if (!ok) return;
    }
  }

  // --- Gather amount ---
  const amountRaw = document.getElementById('amountInput').value;
  const amount    = parseFloat(amountRaw);
  if (!amountRaw || isNaN(amount) || amount <= 0) {
    showToast('Please enter a valid amount greater than 0.', 'error');
    return;
  }

  // --- Gather description ---
  const description = document.getElementById('descriptionInput').value.trim();
  if (!description) { showToast('Please enter a description.', 'error'); return; }

  // --- Gather date ---
  const dateTypeRadio = document.querySelector('input[name="dateType"]:checked');
  const dateType = dateTypeRadio ? dateTypeRadio.value : 'current';
  let dateISO = '';

  if (dateType === 'current') {
    dateISO = new Date().toISOString();
  } else {
    const dateVal = document.getElementById('customDateInput').value;
    const timeVal = document.getElementById('customTimeInput').value;
    if (!dateVal || !timeVal) {
      showToast('Please enter both a custom date and time.', 'error');
      return;
    }

    // Two-layer confirmation for custom date/time
    const displayDateTime = `${dateVal.split('-').reverse().join('/')} at ${timeVal}`;
    const ok = await showConfirm(
      'Confirm Custom Date & Time',
      `Are you sure you want to record this expense on:\n${displayDateTime}?`,
      'Yes, Proceed',
      'Go Back'
    );
    if (!ok) return;

    dateISO = new Date(`${dateVal}T${timeVal}:00`).toISOString();
  }

  // --- Build payload using Factory ---
  const payload = ExpenseFactory.create({ amount, category, description, date: dateISO }, state.idempotencyKey, force);

  // --- Submit ---
  const submitBtn = document.getElementById('submitExpenseBtn');
  submitBtn.disabled    = true;
  submitBtn.textContent = 'Adding…';

  try {
    const { status, data } = await API.createExpense(payload);

    if (status === 201 || (status === 200 && data.idempotent)) {
      closeAddExpenseModal();
      state.currentPage = 1;
      await Promise.all([loadExpenses(), loadCategories()]);
      showToast(data.idempotent ? 'Expense already recorded (no duplicate created).' : 'Expense added successfully!', 'success');

    } else if (status === 409) {
      const dup = data.existing;
      const ok  = await showConfirm(
        'Potential Duplicate Detected',
        `A similar expense was added less than 30 minutes ago:\n\nCategory: ${toCamelCase(dup.category)}\nAmount:   ${formatAmount(dup.amount)}\nDate:     ${formatDate(dup.date)}\n\nDo you still want to add this expense?`,
        'Add Anyway',
        'Cancel'
      );
      if (ok) {
        await handleExpenseSubmit(true); // retry with force=true
      }

    } else {
      showToast(data.error || 'Failed to add expense.', 'error');
    }

  } catch {
    showToast('Network error. Please check your connection and try again.', 'error');
  } finally {
    submitBtn.disabled    = false;
    submitBtn.textContent = 'Add Expense';
  }
}

/* ================================================================
   EXPENSE DETAIL MODAL
   ================================================================ */
function openExpenseDetail(expense) {
  state.currentExpenseId = expense._id;

  document.getElementById('expenseDetailContent').innerHTML = `
    <div class="detail-grid">
      <div class="detail-item">
        <span class="detail-label">Category</span>
        <span class="detail-value">
          <span class="category-badge">${toCamelCase(expense.category)}</span>
        </span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Amount</span>
        <span class="detail-value amount-value">${formatAmount(expense.amount)}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Date</span>
        <span class="detail-value">${formatDate(expense.date)}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Time</span>
        <span class="detail-value">${formatTime(expense.date)}</span>
      </div>
    </div>
    <div class="detail-item detail-desc">
      <span class="detail-label">Description</span>
      <p class="detail-value">${escapeHtml(expense.description)}</p>
    </div>
  `;

  document.getElementById('expenseDetailModal').classList.remove('hidden');
}

/* ================================================================
   DELETE EXPENSE
   ================================================================ */
async function handleDeleteExpense() {
  const ok = await showConfirm(
    'Delete Expense',
    'Are you sure you want to delete this expense?\nThis action cannot be undone.',
    'Delete',
    'Cancel'
  );
  if (!ok) return;

  try {
    await API.deleteExpense(state.currentExpenseId);
    document.getElementById('expenseDetailModal').classList.add('hidden');
    state.currentExpenseId = null;
    state.currentPage = 1;
    await Promise.all([loadExpenses(), loadCategories()]);
    showToast('Expense deleted.', 'success');
  } catch {
    showToast('Failed to delete expense.', 'error');
  }
}

/* ================================================================
   MANAGE CATEGORIES MODAL
   ================================================================ */
async function openManageCategories() {
  const modal   = document.getElementById('manageCatModal');
  const listEl  = document.getElementById('inactiveCatList');
  listEl.innerHTML = '<div class="loader" style="width:24px;height:24px;border-width:2px;margin:1rem auto"></div>';
  modal.classList.remove('hidden');

  try {
    const { categories } = await API.getInactiveCategories();
    listEl.innerHTML = '';

    if (!categories.length) {
      listEl.innerHTML = '<p class="no-inactive">No categories with 0 expenses exist.</p>';
      return;
    }

    categories.forEach(cat => {
      const item = document.createElement('div');
      item.className = 'cat-item';
      item.innerHTML = `
        <div>
          <span class="cat-name">${toCamelCase(cat.type)}</span>
          <span class="cat-count">(${cat.expenseCount} expense${cat.expenseCount !== 1 ? 's' : ''})</span>
        </div>
        <div class="cat-actions">
          <button class="btn-danger-sm" data-type="${escapeHtml(cat.type)}">Delete</button>
        </div>
      `;
      item.querySelector('button').addEventListener('click', async (e) => {
        await handleDeleteCategory(e.currentTarget.dataset.type);
      });
      listEl.appendChild(item);
    });
  } catch {
    listEl.innerHTML = '<p class="no-inactive">Failed to load categories.</p>';
  }
}

async function handleDeleteCategory(type) {
  const ok = await showConfirm(
    'Delete Category',
    `Permanently delete the category "${toCamelCase(type)}"?\nThis cannot be undone.`,
    'Delete',
    'Cancel'
  );
  if (!ok) return;

  try {
    await API.deleteCategory(type);
    await openManageCategories(); // refresh the list
    await loadCategories();
    showToast(`Category "${toCamelCase(type)}" deleted.`, 'success');
  } catch (err) {
    showToast(err.message || 'Failed to delete category.', 'error');
  }
}

/* ================================================================
   BOOT — wire up all event listeners after DOM is ready
   ================================================================ */
document.addEventListener('DOMContentLoaded', () => {

  // Initial data load
  loadCategories();
  loadExpenses();

  // --- Header buttons ---
  document.getElementById('addExpenseBtn').addEventListener('click', openAddExpenseModal);
  document.getElementById('manageCategoriesBtn').addEventListener('click', openManageCategories);

  // --- Add Expense modal close ---
  document.getElementById('closeAddModal').addEventListener('click', closeAddExpenseModal);
  document.getElementById('cancelAddBtn').addEventListener('click', closeAddExpenseModal);
  document.getElementById('addExpenseModal').addEventListener('click', (e) => {
    if (e.target === document.getElementById('addExpenseModal')) closeAddExpenseModal();
  });

  // --- Expense form submit ---
  document.getElementById('expenseForm').addEventListener('submit', (e) => {
    e.preventDefault();
    handleExpenseSubmit(false);
  });

  // --- Category type radio toggle ---
  document.querySelectorAll('input[name="categoryType"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      const isNew = e.target.value === 'new';
      document.getElementById('existingCategoryWrap').classList.toggle('hidden', isNew);
      document.getElementById('newCategoryWrap').classList.toggle('hidden', !isNew);
    });
  });

  // --- Date type radio toggle ---
  document.querySelectorAll('input[name="dateType"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      const isCustom = e.target.value === 'custom';
      document.getElementById('customDateWrap').classList.toggle('hidden', !isCustom);
      if (isCustom) {
        const now = new Date();
        document.getElementById('customDateInput').value = now.toISOString().slice(0, 10);
        document.getElementById('customTimeInput').value = now.toTimeString().slice(0, 5);
      }
    });
  });

  // --- Expense detail modal close ---
  document.getElementById('closeDetailModal').addEventListener('click', () => {
    document.getElementById('expenseDetailModal').classList.add('hidden');
  });
  document.getElementById('expenseDetailModal').addEventListener('click', (e) => {
    if (e.target === document.getElementById('expenseDetailModal')) {
      document.getElementById('expenseDetailModal').classList.add('hidden');
    }
  });

  // --- Delete expense button ---
  document.getElementById('deleteExpenseBtn').addEventListener('click', handleDeleteExpense);

  // --- Manage categories modal close ---
  document.getElementById('closeManageCatModal').addEventListener('click', () => {
    document.getElementById('manageCatModal').classList.add('hidden');
  });
  document.getElementById('manageCatModal').addEventListener('click', (e) => {
    if (e.target === document.getElementById('manageCatModal')) {
      document.getElementById('manageCatModal').classList.add('hidden');
    }
  });

  // --- Escape key closes any open modal ---
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    ['addExpenseModal', 'expenseDetailModal', 'manageCatModal'].forEach(id => {
      document.getElementById(id).classList.add('hidden');
    });
  });

  // --- Category filter ---
  document.getElementById('categoryFilter').addEventListener('change', (e) => {
    state.currentCategory = e.target.value;
    state.currentPage     = 1;
    loadExpenses();
  });

  // --- Sort button (Strategy pattern toggles between date_desc / date_asc) ---
  document.getElementById('sortDateBtn').addEventListener('click', () => {
    state.currentSort = state.currentSort === 'date_desc' ? 'date_asc' : 'date_desc';
    const strategy    = SortStrategy[state.currentSort];
    document.getElementById('sortIcon').textContent  = strategy.icon;
    document.getElementById('sortLabel').textContent = strategy.label;
    state.currentPage = 1;
    loadExpenses();
  });

});
