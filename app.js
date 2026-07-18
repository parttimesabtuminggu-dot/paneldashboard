// ============================================================
// KONFIGURASI
// ============================================================
const API_URL = "https://script.google.com/macros/s/AKfycbyvefj2_hRUNLnLuHhDxsxsccfYMBVfVb4QZQbUqSDK6fSRJxnJQHD9fwwR4nVe8-cs/exec";

// ============================================================
// STATE
// ============================================================
let sheetInfo = [];
let currentSheet = '';
let dataCache = {};
let filteredData = [];
let currentPage = 1;
const ITEMS_PER_PAGE = 15;
let chartInstances = {};
let isDark = false;
let isLoading = false;
let calculatedColumns = [];
let customCharts = [];
let editingCell = null;
let editingRowId = null;
let editingHeader = null;
let savedForms = [];
let currentTab = 'dashboard';
let isEditingMode = false;
let selectedRowId = null;

// ============================================================
// DOM REFS
// ============================================================
const $ = id => document.getElementById(id);
const launchBtn = $('launchBtn');
const appOverlay = $('appOverlay');
const appContainer = $('appContainer');
const loadingScreen = $('loadingScreen');
const progressBar = $('progressBar');
const progressText = $('progressText');
const progressDetail = $('progressDetail');
const toastContainer = $('toastContainer');

// ============================================================
// APP CONTROL
// ============================================================
launchBtn.addEventListener('click', openApp);

async function openApp() {
  if (isLoading) return;
  appOverlay.classList.add('show');
  document.body.style.overflow = 'hidden';
  loadingScreen.classList.remove('hidden');
  await loadAllData();
}

function closeApp() {
  appOverlay.classList.remove('show');
  document.body.style.overflow = '';
}

// Tab switching
document.addEventListener('click', function(e) {
  if (e.target.closest('.tab-btn')) {
    const btn = e.target.closest('.tab-btn');
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    const tabId = btn.dataset.tab;
    document.getElementById('tab-' + tabId).classList.add('active');
    currentTab = tabId;
    if (tabId === 'data') renderDataReport();
    if (tabId === 'analytics') renderAnalytics();
    if (tabId === 'forms') renderFormsList();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const openModals = document.querySelectorAll('.modal-overlay.show');
    openModals.forEach(m => m.classList.remove('show'));
    if (editingCell) cancelCellEdit();
    if (!openModals.length && appOverlay.classList.contains('show')) closeApp();
  }
  if (e.key === 'Enter' && editingCell) {
    e.preventDefault();
    const input = editingCell.querySelector('.editable-input');
    const select = editingCell.querySelector('.editable-select');
    if (input) saveCellEdit(editingRowId, editingHeader, input.value);
    if (select) saveCellEdit(editingRowId, editingHeader, select.value);
  }
});

function toggleTheme() {
  isDark = !isDark;
  appContainer.classList.toggle('dark', isDark);
  document.querySelector('#themeBtn i').className = isDark ? 'fas fa-sun' : 'fas fa-moon';
  updateChartColors();
}

function showHelp() {
  showToast('<i class="fas fa-info-circle"></i> Double-click cell to edit | Enter to save | Escape to cancel', 'info');
}

function getChartColors() {
  const dark = appContainer.classList.contains('dark');
  return { text: dark ? '#cbd5e1' : '#334155', grid: dark ? '#334155' : '#e2e8f0', bg: dark ? '#1e293b' : '#ffffff' };
}

function updateChartColors() {
  const colors = getChartColors();
  Object.values(chartInstances).forEach(chart => {
    if (chart) {
      if (chart.options.scales) {
        if (chart.options.scales.x) { chart.options.scales.x.ticks.color = colors.text; chart.options.scales.x.grid.color = colors.grid; }
        if (chart.options.scales.y) { chart.options.scales.y.ticks.color = colors.text; chart.options.scales.y.grid.color = colors.grid; }
      }
      if (chart.options.plugins?.legend) chart.options.plugins.legend.labels.color = colors.text;
      chart.update();
    }
  });
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = message;
  toastContainer.appendChild(toast);
  setTimeout(() => { 
    toast.style.opacity = '0'; 
    toast.style.transform = 'translateX(100%)'; 
    setTimeout(() => toast.remove(), 300); 
  }, 3000);
}

// ============================================================
// LOADING SYSTEM WITH STEPS
// ============================================================
function updateLoading(progress, detail, stepIndex = -1) {
  progressBar.style.width = progress + '%';
  progressText.textContent = progress + '%';
  progressDetail.textContent = detail;
  
  const steps = document.querySelectorAll('.progress-steps .step');
  steps.forEach((step, index) => {
    step.classList.remove('active', 'done');
    if (index < stepIndex) {
      step.classList.add('done');
      step.innerHTML = step.innerHTML.replace('<i class="fas fa-circle"></i>', '<i class="fas fa-check-circle"></i>');
    } else if (index === stepIndex) {
      step.classList.add('active');
    }
  });
}

async function loadAllData() {
  isLoading = true;
  try {
    // Step 1: Initializing
    updateLoading(5, 'Initializing system...', 0);
    await sleep(300);
    
    // Step 2: Connecting to server
    updateLoading(15, 'Connecting to server...', 1);
    await sleep(300);
    
    // Step 3: Detecting sheets
    updateLoading(25, 'Detecting sheets...', 2);
    const detectResult = await fetch(`${API_URL}?action=detect`);
    const detectData = await detectResult.json();
    if (detectData.status === 'error') throw new Error(detectData.message);
    sheetInfo = detectData.data.sheets;
    await sleep(300);
    
    // Step 4: Loading data
    updateLoading(50, `Loading ${sheetInfo.length} sheets data...`, 3);
    const allDataResult = await fetch(`${API_URL}?action=all`);
    const allData = await allDataResult.json();
    if (allData.status === 'success') {
      Object.keys(allData.data).forEach(sheetName => {
        dataCache[sheetName] = allData.data[sheetName] || [];
      });
    }
    await sleep(300);
    
    // Step 5: Building dashboard
    updateLoading(75, 'Building dashboard interface...', 4);
    buildSheetSelector();
    
    if (sheetInfo.length > 0) {
      currentSheet = sheetInfo[0].name;
      filteredData = [...(dataCache[currentSheet] || [])];
      calculatedColumns = [];
      customCharts = [];
      renderDashboard(currentSheet);
    }
    await sleep(300);
    
    // Step 6: Loading forms
    updateLoading(90, 'Loading saved forms...', 5);
    try {
      savedForms = JSON.parse(localStorage.getItem('savedForms')) || [];
      renderFormsList();
    } catch (e) { savedForms = []; }
    await sleep(300);
    
    // Step 7: Ready!
    updateLoading(100, 'Dashboard ready!', 6);
    await sleep(500);
    
    loadingScreen.classList.add('hidden');
    showToast('<i class="fas fa-check-circle"></i> Dashboard ready!', 'success');
    
  } catch (error) {
    showToast('<i class="fas fa-exclamation-circle"></i> Error: ' + error.message, 'error');
    loadingScreen.classList.add('hidden');
  }
  isLoading = false;
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

// ============================================================
// BUILD SHEET SELECTOR
// ============================================================
function buildSheetSelector() {
  const container = document.querySelector('.sheet-selector');
  if (!container) return;
  
  const label = container.querySelector('span');
  container.innerHTML = '';
  container.appendChild(label);
  
  sheetInfo.forEach((sheet, index) => {
    const btn = document.createElement('button');
    btn.className = `sheet-btn${index === 0 ? ' active' : ''}`;
    btn.dataset.sheet = sheet.name;
    const count = dataCache[sheet.name]?.length || 0;
    btn.innerHTML = `<i class="fas fa-table"></i> ${sheet.name} <span class="count">${count}</span>`;
    btn.onclick = () => switchSheet(sheet.name);
    container.appendChild(btn);
  });
  updateNotifCount();
}

function updateNotifCount() {
  const total = Object.values(dataCache).reduce((sum, arr) => sum + (arr?.length || 0), 0);
  const notif = document.getElementById('notifCount');
  if (notif) notif.textContent = total;
}

function switchSheet(sheetName) {
  if (isLoading) return;
  currentSheet = sheetName;
  currentPage = 1;
  calculatedColumns = [];
  customCharts = [];
  document.querySelectorAll('.sheet-btn').forEach(btn => 
    btn.classList.toggle('active', btn.dataset.sheet === sheetName)
  );
  filteredData = [...(dataCache[sheetName] || [])];
  renderDashboard(sheetName);
  showToast(`<i class="fas fa-table"></i> Switched to ${sheetName}`, 'info');
}

// ============================================================
// RENDER DASHBOARD
// ============================================================
function renderDashboard(sheetName) {
  const sheet = sheetInfo.find(s => s.name === sheetName);
  if (!sheet) return;
  
  const container = document.getElementById('dashboard-content');
  if (!container) return;
  
  // Build dashboard HTML
  let html = `
    <!-- Stats -->
    <div class="stats-row" id="statsRow"></div>
    
    <!-- Summary -->
    <div class="summary-grid" id="summaryGrid"></div>
    
    <!-- Charts -->
    <div class="charts-grid" id="chartsGrid">
      <div class="chart-card">
        <div class="chart-header">
          <h4><i class="fas fa-chart-pie"></i> Distribution</h4>
          <span class="chart-badge" id="mainChartBadge">Auto</span>
        </div>
        <div class="chart-wrapper"><canvas id="mainChart"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-header">
          <h4><i class="fas fa-project-diagram"></i> Relationship</h4>
          <span class="chart-badge" id="trendChartBadge">Auto</span>
        </div>
        <div class="chart-wrapper"><canvas id="trendChart"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-header">
          <h4><i class="fas fa-chart-bar"></i> Categories</h4>
          <span class="chart-badge" id="categoryChartBadge">Auto</span>
        </div>
        <div class="chart-wrapper"><canvas id="categoryChart"></canvas></div>
      </div>
    </div>
    
    <!-- Quick Actions -->
    <div class="quick-actions">
      <button class="qa-btn primary" onclick="openAddModal()"><i class="fas fa-plus"></i> Add Record</button>
      <button class="qa-btn success" onclick="openFormulaModal()"><i class="fas fa-calculator"></i> Formula</button>
      <button class="qa-btn warning" onclick="openChartModal()"><i class="fas fa-chart-bar"></i> Chart</button>
      <button class="qa-btn" onclick="openFormBuilder()"><i class="fas fa-file-alt"></i> Form Builder</button>
      <button class="qa-btn" onclick="exportPDFReport()"><i class="fas fa-file-pdf"></i> PDF</button>
      <button class="qa-btn" onclick="exportFilteredData()"><i class="fas fa-file-excel"></i> CSV</button>
      <button class="qa-btn" onclick="exportImage()"><i class="fas fa-image"></i> Image</button>
    </div>
    
    <!-- Table -->
    <div class="table-section">
      <div class="table-toolbar">
        <div class="search-group">
          <input type="text" id="searchInput" placeholder="Search..." onkeyup="if(event.key==='Enter') searchData()">
          <button class="btn-action-toolbar btn-add" onclick="openAddModal()"><i class="fas fa-plus"></i> Add</button>
          <button class="btn-action-toolbar btn-formula" onclick="openFormulaModal()"><i class="fas fa-calculator"></i> Formula</button>
          <button class="btn-action-toolbar btn-chart" onclick="openChartModal()"><i class="fas fa-chart-bar"></i> Chart</button>
          <button class="btn-action-toolbar btn-form" onclick="openFormBuilder()"><i class="fas fa-file-alt"></i> Form</button>
        </div>
        <span style="font-size:9px;color:var(--text-muted);" id="recordCount">0 records</span>
        <span class="hint"><i class="fas fa-mouse-pointer"></i> Double-click to edit | Enter to save</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead id="tableHeader"></thead>
          <tbody id="tableBody">
            <tr><td colspan="5" style="text-align:center;padding:20px;color:var(--text-muted);">
              <i class="fas fa-spinner fa-spin" style="font-size:14px;display:block;margin-bottom:4px;"></i>
              Loading data...
            </td></tr>
          </tbody>
        </table>
      </div>
      <div class="pagination-bar" id="paginationBar"></div>
    </div>
  `;
  
  container.innerHTML = html;
  
  // Re-bind DOM refs after render
  // Actually render the data
  renderStats(sheet);
  renderSummary(sheet);
  renderTable(sheetName);
  renderCharts(sheetName);
  
  const recordCount = document.getElementById('recordCount');
  if (recordCount) recordCount.textContent = `${filteredData.length} records`;
  updateNotifCount();
}

// ============================================================
// RENDER STATS & SUMMARY
// ============================================================
function renderStats(sheet) {
  const data = filteredData;
  const headers = sheet.headers || [];
  const stats = sheet.stats || {};
  const profile = sheet.profile || {};
  const statsRow = document.getElementById('statsRow');
  if (!statsRow) return;
  
  let html = `
    <div class="stat-item"><div class="stat-number">${data.length}</div><div class="stat-label"><i class="fas fa-database"></i> Records</div></div>
    <div class="stat-item"><div class="stat-number">${headers.length + calculatedColumns.length}</div><div class="stat-label"><i class="fas fa-columns"></i> Columns</div></div>
  `;
  
  const compValues = Object.values(profile.completeness || {});
  const avgComp = compValues.length > 0 ? compValues.reduce((a, b) => a + b, 0) / compValues.length : 0;
  html += `<div class="stat-item"><div class="stat-number">${Math.round(avgComp * 100)}%</div><div class="stat-label"><i class="fas fa-check-circle"></i> Completeness</div></div>`;
  
  let bestNum = null;
  for (const [h, stat] of Object.entries(stats)) {
    if (stat.type === 'numeric' && stat.count > 0 && (!bestNum || stat.count > bestNum.stat.count)) bestNum = { header: h, stat: stat };
  }
  if (bestNum) {
    const name = bestNum.header.length > 10 ? bestNum.header.substring(0, 8) + '…' : bestNum.header;
    html += `
      <div class="stat-item"><div class="stat-number">${formatNumber(bestNum.stat.average)}</div><div class="stat-label"><i class="fas fa-chart-line"></i> Avg ${name}</div></div>
      <div class="stat-item"><div class="stat-number">${formatNumber(bestNum.stat.sum)}</div><div class="stat-label"><i class="fas fa-coins"></i> Total ${name}</div></div>
    `;
  }
  statsRow.innerHTML = html;
}

function renderSummary(sheet) {
  const data = filteredData;
  const stats = sheet.stats || {};
  const summaryGrid = document.getElementById('summaryGrid');
  if (!summaryGrid) return;
  
  let html = '';
  const numCols = Object.keys(stats).filter(k => stats[k].type === 'numeric');
  
  numCols.slice(0, 4).forEach(col => {
    const stat = stats[col];
    if (stat && stat.count > 0) {
      html += `
        <div class="summary-card">
          <div class="summary-title">${col}</div>
          <div class="summary-value">${formatNumber(stat.average)}</div>
          <div class="summary-desc">Min: ${formatNumber(stat.min)} | Max: ${formatNumber(stat.max)}</div>
        </div>
      `;
    }
  });
  
  const qualityScore = sheet.qualityScore || 75;
  html += `
    <div class="summary-card" style="border-left:4px solid ${qualityScore > 70 ? 'var(--green)' : qualityScore > 40 ? 'var(--orange)' : 'var(--red)'};">
      <div class="summary-title">Data Quality Score</div>
      <div class="summary-value">${qualityScore}/100</div>
      <div class="summary-desc">${qualityScore > 70 ? '✅ Good' : qualityScore > 40 ? '⚠️ Needs improvement' : '❌ Poor'}</div>
    </div>
  `;
  
  summaryGrid.innerHTML = html || '<div class="summary-card"><div class="summary-title">No summary data</div></div>';
}

// ============================================================
// RENDER TABLE WITH EDITING
// ============================================================
function renderTable(sheetName) {
  const data = filteredData;
  const sheet = sheetInfo.find(s => s.name === sheetName);
  const baseHeaders = sheet?.headers || [];
  const displayHeaders = [...baseHeaders, ...calculatedColumns.map(c => c.as)];
  
  if (displayHeaders.length === 0 || data.length === 0) {
    const tbody = document.getElementById('tableBody');
    if (tbody) tbody.innerHTML = `<tr><td style="text-align:center;padding:20px;color:var(--text-muted);">No data available</td></tr>`;
    const thead = document.getElementById('tableHeader');
    if (thead) thead.innerHTML = '';
    renderPagination(0);
    return;
  }
  
  let headerHtml = '<tr>';
  displayHeaders.slice(0, 10).forEach(h => {
    const shortH = h.length > 15 ? h.substring(0, 12) + '…' : h;
    const isCalc = calculatedColumns.some(c => c.as === h);
    headerHtml += `<th class="${isCalc ? 'is-calculated' : ''}" onclick="sortTable('${h}')" title="${h}">
      ${isCalc ? '<i class="fas fa-calculator" style="font-size:8px;margin-right:3px;"></i>' : ''}${shortH} <i class="fas fa-sort" style="font-size:7px;"></i>
    </th>`;
  });
  headerHtml += '<th>Actions</th></tr>';
  
  const thead = document.getElementById('tableHeader');
  if (thead) thead.innerHTML = headerHtml;
  
  const start = (currentPage - 1) * ITEMS_PER_PAGE;
  const pageItems = data.slice(start, start + ITEMS_PER_PAGE);
  
  let bodyHtml = '';
  pageItems.forEach((item, index) => {
    const rowId = item.id || item.ID || item._id || item.no || item.kode || item.number || item.nik || item.uuid || 'row_' + index;
    
    bodyHtml += `<tr data-row-id="${rowId}" data-index="${index}">`;
    displayHeaders.slice(0, 10).forEach(h => {
      let value = item[h];
      if (value === undefined || value === null) value = '';
      
      let cellClass = '';
      let displayValue = '';
      
      if (typeof value === 'number') {
        displayValue = formatNumber(value);
        if (value < 0) cellClass = 'cell-negative';
        else if (value > 0) cellClass = 'cell-positive';
      } else if (typeof value === 'boolean') {
        displayValue = value ? 'Yes' : 'No';
      } else {
        displayValue = String(value);
        const lowerVal = String(value).toLowerCase();
        if (h.toLowerCase().includes('status') || h.toLowerCase().includes('tahap')) {
          if (lowerVal.includes('selesai') || lowerVal.includes('completed') || lowerVal.includes('done')) {
            displayValue = `<span class="badge badge-success">${value}</span>`;
          } else if (lowerVal.includes('pending') || lowerVal.includes('proses')) {
            displayValue = `<span class="badge badge-warning">${value}</span>`;
          } else if (lowerVal.includes('gagal') || lowerVal.includes('failed')) {
            displayValue = `<span class="badge badge-danger">${value}</span>`;
          } else if (lowerVal.includes('active') || lowerVal.includes('aktif')) {
            displayValue = `<span class="badge badge-info">${value}</span>`;
          } else if (lowerVal.includes('approved') || lowerVal.includes('disetujui')) {
            displayValue = `<span class="badge badge-success">${value}</span>`;
          }
        }
        if (typeof value === 'string' && value.length > 25 && !displayValue.includes('<span')) {
          displayValue = value.substring(0, 22) + '…';
        }
      }
      
      const isCalc = calculatedColumns.some(c => c.as === h);
      const bgStyle = isCalc ? 'style="background:var(--bg-calculated);"' : '';
      const isCategory = sheet?.profile?.textColumns?.includes(h) && (sheet?.stats[h]?.unique || 0) <= 15;
      
      bodyHtml += `
        <td class="editable ${cellClass}" data-header="${h}" ${bgStyle} ondblclick="startCellEdit(this, '${rowId}', '${h}', ${isCategory})">
          <span class="editable-value">${displayValue}</span>
          ${isCategory ? 
            `<select class="editable-select" data-header="${h}" onchange="saveCellEdit('${rowId}', '${h}', this.value)" onblur="cancelCellEdit()">
              <option value="">-- Select --</option>
              ${getUniqueValues(h).map(v => `<option value="${v}" ${v === value ? 'selected' : ''}>${v}</option>`).join('')}
            </select>` :
            `<input class="editable-input" type="text" value="${typeof value === 'string' ? value.replace(/"/g, '&quot;') : value}" 
                   data-header="${h}" onkeydown="handleCellEditKey(event, '${rowId}', '${h}')" onblur="saveCellEdit('${rowId}', '${h}', this.value)">`
          }
        </td>
      `;
    });
    bodyHtml += `<td>
      <button class="btn-edit" onclick="editRecord('${rowId}')"><i class="fas fa-edit"></i></button>
      <button class="btn-delete" onclick="deleteItem('${rowId}')"><i class="fas fa-trash"></i></button>
    </td></tr>`;
  });
  
  const tbody = document.getElementById('tableBody');
  if (tbody) tbody.innerHTML = bodyHtml;
  renderPagination(data.length);
}

function getUniqueValues(header) {
  const data = dataCache[currentSheet] || [];
  const unique = [...new Set(data.map(item => item[header]).filter(v => v !== '' && v !== null && v !== undefined))];
  return unique.sort();
}

// ============================================================
// CELL EDITING (FIXED)
// ============================================================
function startCellEdit(td, rowId, header, isCategory) {
  if (editingCell) cancelCellEdit();
  
  // Make sure we're editing the right cell
  const row = td.closest('tr');
  if (!row) return;
  
  editingCell = td;
  editingRowId = rowId;
  editingHeader = header;
  
  // Add editing class to row
  row.classList.add('editing');
  td.classList.add('editing');
  
  if (isCategory) {
    const select = td.querySelector('.editable-select');
    if (select) {
      select.style.display = 'block';
      setTimeout(() => select.focus(), 50);
    }
  } else {
    const input = td.querySelector('.editable-input');
    if (input) {
      input.style.display = 'block';
      setTimeout(() => {
        input.focus();
        input.select();
      }, 50);
    }
  }
  
  const valueSpan = td.querySelector('.editable-value');
  if (valueSpan) valueSpan.style.display = 'none';
}

function handleCellEditKey(event, rowId, header) {
  if (event.key === 'Enter') {
    event.preventDefault();
    const input = event.target;
    saveCellEdit(rowId, header, input.value);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    cancelCellEdit();
  }
}

function cancelCellEdit() {
  if (!editingCell) return;
  
  const row = editingCell.closest('tr');
  if (row) row.classList.remove('editing');
  editingCell.classList.remove('editing');
  
  const input = editingCell.querySelector('.editable-input');
  const select = editingCell.querySelector('.editable-select');
  if (input) input.style.display = 'none';
  if (select) select.style.display = 'none';
  
  const valueSpan = editingCell.querySelector('.editable-value');
  if (valueSpan) valueSpan.style.display = 'inline';
  
  editingCell = null;
  editingRowId = null;
  editingHeader = null;
}

async function saveCellEdit(rowId, header, newValue) {
  const data = getRowData(rowId);
  if (!data) {
    cancelCellEdit();
    return;
  }

  let parsedValue = newValue;
  const oldValue = data[header];
  
  // Preserve type
  if (typeof oldValue === 'number') parsedValue = parseFloat(newValue) || 0;
  else if (typeof oldValue === 'boolean') parsedValue = (newValue === 'true' || newValue === '1');
  else if (oldValue instanceof Date) parsedValue = new Date(newValue);

  if (parsedValue !== oldValue && parsedValue !== '') {
    showToast('<i class="fas fa-spinner fa-spin"></i> Saving...', 'info');
    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'update', 
          sheet: currentSheet, 
          id: rowId, 
          data: { [header]: parsedValue } 
        })
      });
      const result = await response.json();
      
      if (result.status === 'success') {
        data[header] = parsedValue;
        showToast('<i class="fas fa-check"></i> Saved!', 'success');
        renderTable(currentSheet);
      } else {
        showToast('<i class="fas fa-times"></i> ' + (result.message || 'Save failed'), 'error');
      }
    } catch (e) {
      showToast('<i class="fas fa-times"></i> Save failed: ' + e.message, 'error');
    }
  }
  cancelCellEdit();
}

function getRowData(rowId) {
  const data = filteredData.length > 0 ? filteredData : dataCache[currentSheet] || [];
  return data.find(item => {
    const id = item.id || item.ID || item._id || item.no || item.kode || item.number || item.nik || item.uuid || '';
    return String(id).trim() === String(rowId).trim();
  });
}

// ============================================================
// CRUD OPERATIONS (FIXED)
// ============================================================
function openAddModal() {
  const sheet = sheetInfo.find(s => s.name === currentSheet);
  const headers = sheet?.headers || [];
  
  const modal = createModal('Add New Record', `
    <form id="addRecordForm" onsubmit="event.preventDefault(); saveNewRecord();">
      <div id="addRecordFields"></div>
      <div class="form-actions">
        <button type="submit" class="btn-save"><i class="fas fa-save"></i> Save</button>
        <button type="button" class="btn-cancel" onclick="closeModal(this)">Cancel</button>
      </div>
    </form>
  `);
  
  const fieldsContainer = modal.querySelector('#addRecordFields');
  let fieldsHtml = '';
  headers.forEach(h => {
    if (h.toLowerCase().includes('id')) return;
    const type = h.toLowerCase().includes('date') ? 'date' : 
                 h.toLowerCase().includes('email') ? 'email' : 
                 h.toLowerCase().includes('number') || h.toLowerCase().includes('qty') || h.toLowerCase().includes('price') ? 'number' : 'text';
    fieldsHtml += `<div class="form-group"><label>${h}</label><input type="${type}" id="add_f_${h}" class="add-field"></div>`;
  });
  fieldsContainer.innerHTML = fieldsHtml;
  
  modal.classList.add('show');
}

async function saveNewRecord() {
  const sheet = sheetInfo.find(s => s.name === currentSheet);
  const headers = sheet?.headers || [];
  const data = {};
  
  headers.forEach(h => {
    if (h.toLowerCase().includes('id')) return;
    const input = document.getElementById(`add_f_${h}`);
    if (input) data[h] = input.value;
  });
  
  showToast('<i class="fas fa-spinner fa-spin"></i> Saving...', 'info');
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', sheet: currentSheet, data })
    });
    const result = await response.json();
    
    if (result.status === 'success') {
      showToast('<i class="fas fa-check"></i> Record added!', 'success');
      // Refresh data
      const res = await fetch(`${API_URL}?action=read&sheet=${encodeURIComponent(currentSheet)}&limit=10000`);
      const dataResult = await res.json();
      if (dataResult.status === 'success') {
        dataCache[currentSheet] = dataResult.data.items || [];
        filteredData = [...dataCache[currentSheet]];
        renderDashboard(currentSheet);
      }
      closeModal(document.querySelector('.modal-overlay.show'));
    } else {
      showToast('<i class="fas fa-times"></i> ' + (result.message || 'Save failed'), 'error');
    }
  } catch (e) {
    showToast('<i class="fas fa-times"></i> Error: ' + e.message, 'error');
  }
}

function editRecord(rowId) {
  const data = getRowData(rowId);
  if (!data) return;
  
  const sheet = sheetInfo.find(s => s.name === currentSheet);
  const headers = sheet?.headers || [];
  
  const modal = createModal('Edit Record', `
    <form id="editRecordForm" onsubmit="event.preventDefault(); updateRecord('${rowId}');">
      <div id="editRecordFields"></div>
      <div class="form-actions">
        <button type="submit" class="btn-save"><i class="fas fa-save"></i> Update</button>
        <button type="button" class="btn-cancel" onclick="closeModal(this)">Cancel</button>
      </div>
    </form>
  `);
  
  const fieldsContainer = modal.querySelector('#editRecordFields');
  let fieldsHtml = '';
  headers.forEach(h => {
    if (h.toLowerCase().includes('id')) return;
    const val = data[h] || '';
    const type = h.toLowerCase().includes('date') ? 'date' : 
                 h.toLowerCase().includes('email') ? 'email' : 
                 h.toLowerCase().includes('number') || h.toLowerCase().includes('qty') || h.toLowerCase().includes('price') ? 'number' : 'text';
    fieldsHtml += `<div class="form-group"><label>${h}</label><input type="${type}" id="edit_f_${h}" value="${val}"></div>`;
  });
  fieldsContainer.innerHTML = fieldsHtml;
  
  modal.classList.add('show');
}

async function updateRecord(rowId) {
  const sheet = sheetInfo.find(s => s.name === currentSheet);
  const headers = sheet?.headers || [];
  const data = {};
  
  headers.forEach(h => {
    if (h.toLowerCase().includes('id')) return;
    const input = document.getElementById(`edit_f_${h}`);
    if (input) data[h] = input.value;
  });
  
  showToast('<i class="fas fa-spinner fa-spin"></i> Updating...', 'info');
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', sheet: currentSheet, id: rowId, data })
    });
    const result = await response.json();
    
    if (result.status === 'success') {
      showToast('<i class="fas fa-check"></i> Record updated!', 'success');
      const res = await fetch(`${API_URL}?action=read&sheet=${encodeURIComponent(currentSheet)}&limit=10000`);
      const dataResult = await res.json();
      if (dataResult.status === 'success') {
        dataCache[currentSheet] = dataResult.data.items || [];
        filteredData = [...dataCache[currentSheet]];
        renderDashboard(currentSheet);
      }
      closeModal(document.querySelector('.modal-overlay.show'));
    } else {
      showToast('<i class="fas fa-times"></i> ' + (result.message || 'Update failed'), 'error');
    }
  } catch (e) {
    showToast('<i class="fas fa-times"></i> Error: ' + e.message, 'error');
  }
}

async function deleteItem(rowId) {
  if (!confirm('Delete this record?')) return;
  
  showToast('<i class="fas fa-spinner fa-spin"></i> Deleting...', 'info');
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', sheet: currentSheet, id: rowId })
    });
    const result = await response.json();
    
    if (result.status === 'success') {
      showToast('<i class="fas fa-check"></i> Deleted!', 'success');
      const res = await fetch(`${API_URL}?action=read&sheet=${encodeURIComponent(currentSheet)}&limit=10000`);
      const dataResult = await res.json();
      if (dataResult.status === 'success') {
        dataCache[currentSheet] = dataResult.data.items || [];
        filteredData = [...dataCache[currentSheet]];
        renderDashboard(currentSheet);
      }
    } else {
      showToast('<i class="fas fa-times"></i> ' + (result.message || 'Delete failed'), 'error');
    }
  } catch (e) {
    showToast('<i class="fas fa-times"></i> Error: ' + e.message, 'error');
  }
}

// ============================================================
// MODAL HELPER
// ============================================================
function createModal(title, content) {
  // Remove existing modals
  const existing = document.querySelector('.modal-overlay.show');
  if (existing) existing.classList.remove('show');
  
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay show';
  overlay.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <h2>${title}</h2>
        <button class="modal-close" onclick="closeModal(this)"><i class="fas fa-times"></i></button>
      </div>
      ${content}
    </div>
  `;
  document.body.appendChild(overlay);
  return overlay;
}

function closeModal(element) {
  const overlay = element.closest ? element.closest('.modal-overlay') : document.querySelector('.modal-overlay.show');
  if (overlay) {
    overlay.classList.remove('show');
    setTimeout(() => overlay.remove(), 300);
  }
}

// ============================================================
// FORMULA BUILDER (FIXED)
// ============================================================
function openFormulaModal() {
  const sheet = sheetInfo.find(s => s.name === currentSheet);
  const headers = sheet?.headers || [];
  
  const modal = createModal('Formula Builder Pro', `
    <p style="font-size:11px;color:var(--text-muted);margin-bottom:10px;">
      Buat kolom kalkulasi. Klik kolom untuk insert referensi.
    </p>
    <div class="form-group">
      <label>Nama Kolom Baru <span class="req">*</span></label>
      <input type="text" id="formulaNewName" placeholder="Misal: Total, Margin">
    </div>
    <div class="form-group">
      <label>Formula <span class="req">*</span></label>
      <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:4px;">
        ${['[', ']', ' + ', ' - ', ' * ', ' / ', '(', ')', 'SUM(', 'AVG(', 'IF(', 'CONCAT('].map(op => 
          `<button type="button" class="qa-btn" onclick="insertFormulaRef('${op}')">${op}</button>`
        ).join('')}
      </div>
      <input type="text" id="formulaInput" placeholder='[Harga] * [Qty]'>
    </div>
    <div class="form-group">
      <label>Kolom Tersedia (klik untuk insert)</label>
      <div id="formulaColumns" style="display:flex;gap:4px;flex-wrap:wrap;padding:4px;background:var(--bg-hover);border-radius:4px;min-height:30px;">
        ${headers.map(h => `<button class="qa-btn" onclick="insertFormulaRef('[${h}]')" style="font-size:9px;padding:2px 8px;">${h}</button>`).join('')}
      </div>
    </div>
    <div class="form-group">
      <label>Preview</label>
      <input type="text" id="formulaPreview" readonly style="background:var(--bg-hover);font-family:monospace;font-size:11px;">
    </div>
    <div class="form-actions">
      <button class="btn-save" onclick="applyFormula()"><i class="fas fa-bolt"></i> Apply</button>
      <button class="btn-cancel" onclick="closeModal(this)">Cancel</button>
    </div>
  `);
  
  document.getElementById('formulaInput').oninput = updateFormulaPreview;
  document.getElementById('formulaNewName').oninput = updateFormulaPreview;
  modal.classList.add('show');
}

function insertFormulaRef(text) {
  const input = document.getElementById('formulaInput');
  if (!input) return;
  const start = input.selectionStart;
  const end = input.selectionEnd;
  input.value = input.value.substring(0, start) + text + input.value.substring(end);
  input.focus();
  input.selectionStart = input.selectionEnd = start + text.length;
  updateFormulaPreview();
}

function updateFormulaPreview() {
  const formula = document.getElementById('formulaInput')?.value || '';
  const data = filteredData.length > 0 ? filteredData : (dataCache[currentSheet] || []);
  const preview = document.getElementById('formulaPreview');
  if (!preview) return;
  
  if (!formula || data.length === 0) {
    preview.value = 'Preview will appear here';
    return;
  }
  
  try {
    const firstRow = data[0];
    const result = evaluateFormulaOnRow(formula, firstRow);
    preview.value = `Hasil: ${result}`;
  } catch (e) {
    preview.value = 'Error: ' + e.message;
  }
}

function evaluateFormulaOnRow(formula, row) {
  try {
    let processed = formula;
    const matches = formula.match(/\[([^\]]+)\]/g) || [];
    matches.forEach(ref => {
      const colName = ref.replace(/[\[\]]/g, '');
      const val = row[colName] !== undefined ? row[colName] : 0;
      const safeVal = typeof val === 'string' ? `"${val.replace(/"/g, '\\"')}"` : val;
      processed = processed.replace(ref, safeVal);
    });
    return Function('"use strict"; return (' + processed + ')')();
  } catch (e) {
    return '#ERROR: ' + e.message;
  }
}

async function applyFormula() {
  const newName = document.getElementById('formulaNewName')?.value.trim();
  const formula = document.getElementById('formulaInput')?.value.trim();
  
  if (!newName || !formula) {
    showToast('<i class="fas fa-exclamation-circle"></i> Nama dan formula wajib diisi', 'error');
    return;
  }

  showToast('<i class="fas fa-spinner fa-spin"></i> Processing...', 'info');
  closeModal(document.querySelector('.modal-overlay.show'));

  try {
    const data = [...filteredData];
    const newData = data.map(row => {
      const newRow = { ...row };
      try {
        newRow[newName] = evaluateFormulaOnRow(formula, row);
      } catch (e) {
        newRow[newName] = '#ERROR';
      }
      return newRow;
    });
    
    calculatedColumns.push({ as: newName, formula: formula });
    filteredData = newData;
    dataCache[currentSheet] = newData;
    
    showToast(`<i class="fas fa-check-circle"></i> Column "${newName}" created!`, 'success');
    renderDashboard(currentSheet);
  } catch (error) {
    showToast('<i class="fas fa-times-circle"></i> Error: ' + error.message, 'error');
  }
}

// ============================================================
// CHART BUILDER (ENHANCED)
// ============================================================
function openChartModal() {
  const sheet = sheetInfo.find(s => s.name === currentSheet);
  const headers = sheet?.headers || [];
  const textCols = sheet?.profile?.textColumns || [];
  const numCols = sheet?.profile?.numericColumns || [];
  
  const modal = createModal('Custom Chart Builder', `
    <div class="form-row">
      <div class="form-group">
        <label>Tipe Chart <span class="req">*</span></label>
        <select id="chartType">
          <option value="bar">Bar Chart</option>
          <option value="line">Line Chart</option>
          <option value="pie">Pie Chart</option>
          <option value="doughnut">Doughnut Chart</option>
          <option value="scatter">Scatter Plot</option>
          <option value="radar">Radar Chart</option>
          <option value="polarArea">Polar Area</option>
        </select>
      </div>
      <div class="form-group">
        <label>Agregasi <span class="req">*</span></label>
        <select id="chartAggregation">
          <option value="sum">SUM</option>
          <option value="avg">AVERAGE</option>
          <option value="count">COUNT</option>
          <option value="min">MIN</option>
          <option value="max">MAX</option>
          <option value="median">MEDIAN</option>
        </select>
      </div>
    </div>
    <div class="form-group">
      <label>Kolom Kategori <span class="req">*</span></label>
      <select id="chartCategoryColumn">
        ${textCols.length > 0 ? textCols.map(c => `<option value="${c}">${c}</option>`).join('') : 
          headers.map(c => `<option value="${c}">${c}</option>`).join('')}
      </select>
    </div>
    <div class="form-group">
      <label>Kolom Nilai <span class="req">*</span></label>
      <select id="chartValueColumn">
        ${numCols.length > 0 ? numCols.map(c => `<option value="${c}">${c}</option>`).join('') : 
          headers.map(c => `<option value="${c}">${c}</option>`).join('')}
      </select>
    </div>
    <div class="form-group">
      <label>Judul Chart</label>
      <input type="text" id="chartTitle" placeholder="Judul chart...">
    </div>
    <div class="form-actions">
      <button class="btn-save" onclick="createCustomChart()"><i class="fas fa-chart-bar"></i> Create</button>
      <button class="btn-cancel" onclick="closeModal(this)">Cancel</button>
    </div>
  `);
  
  modal.classList.add('show');
}

function createCustomChart() {
  const chartType = document.getElementById('chartType')?.value || 'bar';
  const aggregation = document.getElementById('chartAggregation')?.value || 'sum';
  const categoryCol = document.getElementById('chartCategoryColumn')?.value;
  const valueCol = document.getElementById('chartValueColumn')?.value;
  const title = document.getElementById('chartTitle')?.value || `${aggregation} ${valueCol} per ${categoryCol}`;
  
  if (!categoryCol || !valueCol) {
    showToast('<i class="fas fa-exclamation-circle"></i> Pilih kolom kategori dan nilai', 'error');
    return;
  }

  const data = filteredData.length > 0 ? filteredData : (dataCache[currentSheet] || []);
  
  // Enhanced aggregation with more detailed stats
  const agg = {};
  data.forEach(d => {
    const cat = d[categoryCol] || 'Unknown';
    const val = parseFloat(d[valueCol]) || 0;
    if (!agg[cat]) agg[cat] = { 
      sum: 0, count: 0, min: Infinity, max: -Infinity, 
      values: [], sumSq: 0 
    };
    agg[cat].sum += val;
    agg[cat].count += 1;
    agg[cat].min = Math.min(agg[cat].min, val);
    agg[cat].max = Math.max(agg[cat].max, val);
    agg[cat].values.push(val);
    agg[cat].sumSq += val * val;
  });

  let chartData = Object.entries(agg).map(([cat, d]) => {
    let value = 0;
    const avg = d.count > 0 ? d.sum / d.count : 0;
    const variance = d.count > 0 ? (d.sumSq / d.count) - (avg * avg) : 0;
    const stdDev = Math.sqrt(Math.max(0, variance));
    
    if (aggregation === 'sum') value = d.sum;
    else if (aggregation === 'avg') value = avg;
    else if (aggregation === 'count') value = d.count;
    else if (aggregation === 'min') value = d.min;
    else if (aggregation === 'max') value = d.max;
    else if (aggregation === 'median') {
      const sorted = [...d.values].sort((a, b) => a - b);
      value = sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 0;
    }
    return { 
      label: cat, 
      value: value,
      count: d.count,
      min: d.min,
      max: d.max,
      avg: avg,
      stdDev: stdDev,
      total: d.sum
    };
  }).sort((a, b) => b.value - a.value).slice(0, 12);

  // Store more detailed data
  customCharts.push({ 
    type: chartType, 
    title, 
    data: chartData, 
    categoryCol, 
    valueCol,
    aggregation,
    metadata: { totalItems: data.length, categories: chartData.length }
  });
  
  renderCustomCharts();
  closeModal(document.querySelector('.modal-overlay.show'));
  showToast(`<i class="fas fa-check-circle"></i> Chart "${title}" created with ${chartData.length} categories!`, 'success');
}

function renderCustomCharts() {
  document.querySelectorAll('.custom-chart-card').forEach(el => el.remove());
  
  const chartsGrid = document.getElementById('chartsGrid');
  if (!chartsGrid) return;
  
  customCharts.forEach((chart, index) => {
    const card = document.createElement('div');
    card.className = 'chart-card custom-chart-card';
    card.innerHTML = `
      <div class="chart-header">
        <h4><i class="fas fa-chart-${chart.type === 'pie' || chart.type === 'doughnut' ? 'pie' : 'bar'}"></i> ${chart.title}</h4>
        <div>
          <span style="font-size:7px;color:var(--text-muted);margin-right:8px;">${chart.data.length} categories</span>
          <button onclick="removeCustomChart(${index})" style="background:var(--red);color:#fff;border:none;border-radius:4px;padding:1px 6px;cursor:pointer;font-size:8px;"><i class="fas fa-times"></i></button>
        </div>
      </div>
      <div class="chart-wrapper"><canvas id="customChart${index}"></canvas></div>
      <div style="display:flex;gap:8px;margin-top:4px;font-size:7px;color:var(--text-muted);flex-wrap:wrap;">
        <span>Total: ${chart.metadata?.totalItems || 0} items</span>
        <span>Avg: ${formatNumber(chart.data.reduce((a,b) => a + b.value, 0) / chart.data.length)}</span>
        <span>Max: ${formatNumber(Math.max(...chart.data.map(d => d.value)))}</span>
      </div>
    `;
    chartsGrid.appendChild(card);

    const ctx = document.getElementById(`customChart${index}`).getContext('2d');
    const colors = getChartColors();
    const chartColors = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6', '#f97316', '#8b5cf6', '#2dd4bf', '#f472b6'];
    
    if (chartInstances[`customChart${index}`]) chartInstances[`customChart${index}`].destroy();
    
    const isPie = chart.type === 'pie' || chart.type === 'doughnut' || chart.type === 'polarArea';
    const isRadar = chart.type === 'radar';
    
    chartInstances[`customChart${index}`] = new Chart(ctx, {
      type: chart.type,
      data: {
        labels: chart.data.map(d => d.label.length > 12 ? d.label.substring(0, 10) + '…' : d.label),
        datasets: [{
          label: chart.title,
          data: chart.data.map(d => d.value),
          backgroundColor: isPie ? chartColors.slice(0, chart.data.length) : 
                           isRadar ? 'rgba(59, 130, 246, 0.2)' : 'rgba(59, 130, 246, 0.7)',
          borderColor: isPie ? chartColors.slice(0, chart.data.length) : '#3b82f6',
          borderWidth: isPie ? 2 : 1,
          pointRadius: chart.type === 'line' ? 3 : (isRadar ? 4 : undefined),
          tension: chart.type === 'line' ? 0.3 : undefined,
          fill: chart.type === 'line' || isRadar
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { 
            position: isPie ? 'right' : 'top',
            labels: { color: colors.text, font: { size: 8 }, boxWidth: 10, padding: 6 }
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                const label = context.label || '';
                const value = context.parsed.value || context.parsed.r || 0;
                return `${label}: ${formatNumber(value)}`;
              }
            }
          }
        },
        scales: isPie ? {} : {
          x: { 
            ticks: { color: colors.text, font: { size: 7 }, maxRotation: 30, minRotation: 0 },
            grid: { color: colors.grid }
          },
          y: { 
            ticks: { color: colors.text, font: { size: 7 } },
            grid: { color: colors.grid },
            beginAtZero: true
          }
        }
      }
    });
  });
}

function removeCustomChart(index) {
  customCharts.splice(index, 1);
  renderCustomCharts();
  showToast('<i class="fas fa-check-circle"></i> Chart removed', 'success');
}

// ============================================================
// RENDER CHARTS (Auto)
// ============================================================
function renderCharts(sheetName) {
  const data = filteredData;
  const sheet = sheetInfo.find(s => s.name === sheetName);
  const stats = sheet?.stats || {};
  const colors = getChartColors();
  const chartColors = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6', '#f97316', '#8b5cf6'];

  // 1. DISTRIBUTION CHART
  let bestCatCol = null, bestCatCount = 0;
  for (const [header, stat] of Object.entries(stats)) {
    if (stat.type === 'text' && stat.unique > 1 && stat.unique <= 15 && stat.unique > bestCatCount) {
      bestCatCount = stat.unique; bestCatCol = header;
    }
  }

  const mainCtx = document.getElementById('mainChart');
  if (!mainCtx) return;
  const mainCtx2 = mainCtx.getContext('2d');
  if (chartInstances.mainChart) chartInstances.mainChart.destroy();

  if (bestCatCol && stats[bestCatCol]?.distribution) {
    const dist = stats[bestCatCol].distribution;
    const entries = Object.entries(dist).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const badge = document.getElementById('mainChartBadge');
    if (badge) badge.textContent = bestCatCol;
    chartInstances.mainChart = new Chart(mainCtx2, {
      type: 'doughnut',
      data: { 
        labels: entries.map(e => e[0].length > 12 ? e[0].substring(0, 10) + '…' : e[0]), 
        datasets: [{ 
          data: entries.map(e => e[1]), 
          backgroundColor: chartColors.slice(0, entries.length), 
          borderWidth: 2, 
          borderColor: colors.bg 
        }] 
      },
      options: { 
        responsive: true, 
        maintainAspectRatio: false, 
        plugins: { 
          legend: { 
            position: 'right', 
            labels: { color: colors.text, font: { size: 8 }, usePointStyle: true, boxWidth: 10, padding: 4 } 
          } 
        } 
      }
    });
  } else {
    const badge = document.getElementById('mainChartBadge');
    if (badge) badge.textContent = 'No Categories';
    chartInstances.mainChart = new Chart(mainCtx2, { 
      type: 'doughnut', 
      data: { labels: ['No Data'], datasets: [{ data: [1], backgroundColor: ['#94a3b8'] }] }, 
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } 
    });
  }

  // 2. RELATIONSHIP CHART
  const relCtx = document.getElementById('trendChart');
  if (!relCtx) return;
  const relCtx2 = relCtx.getContext('2d');
  if (chartInstances.trendChart) chartInstances.trendChart.destroy();

  const numCols = Object.entries(stats).filter(([h, s]) => s.type === 'numeric' && s.count > 2).map(([h]) => h);
  
  if (numCols.length >= 2 && data.length > 5) {
    const col1 = numCols[0], col2 = numCols[1];
    const badge = document.getElementById('trendChartBadge');
    if (badge) badge.textContent = `${col1} vs ${col2}`;
    
    const sortedData = [...data].sort((a, b) => (parseFloat(a[col1]) || 0) - (parseFloat(b[col1]) || 0)).slice(0, 30);
    
    chartInstances.trendChart = new Chart(relCtx2, {
      type: 'bar',
      data: {
        labels: sortedData.map((_, i) => `${i+1}`),
        datasets: [
          { 
            label: col1, 
            data: sortedData.map(d => parseFloat(d[col1]) || 0), 
            backgroundColor: 'rgba(59, 130, 246, 0.6)',
            borderRadius: 3
          },
          { 
            label: col2, 
            data: sortedData.map(d => parseFloat(d[col2]) || 0), 
            type: 'line', 
            borderColor: '#f59e0b', 
            backgroundColor: 'rgba(245, 158, 11, 0.1)', 
            borderWidth: 2, 
            pointRadius: 3, 
            tension: 0.3, 
            fill: true 
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { 
          legend: { 
            labels: { color: colors.text, font: { size: 8 }, boxWidth: 10, padding: 4 } 
          } 
        },
        scales: {
          x: { ticks: { display: false }, grid: { color: colors.grid } },
          y: { 
            ticks: { color: colors.text, font: { size: 7 }, callback: v => v >= 1000 ? (v/1000)+'k' : v }, 
            grid: { color: colors.grid } 
          }
        }
      }
    });
  } else {
    const badge = document.getElementById('trendChartBadge');
    if (badge) badge.textContent = 'No Relations';
    chartInstances.trendChart = new Chart(relCtx2, { 
      type: 'bar', 
      data: { labels: ['No Data'], datasets: [{ data: [0], backgroundColor: ['#94a3b8'] }] }, 
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } 
    });
  }

  // 3. CATEGORY CHART
  const categoryCtx = document.getElementById('categoryChart');
  if (!categoryCtx) return;
  const categoryCtx2 = categoryCtx.getContext('2d');
  if (chartInstances.categoryChart) chartInstances.categoryChart.destroy();

  let secondCatCol = null;
  for (const [header, stat] of Object.entries(stats)) {
    if (stat.type === 'text' && stat.unique > 1 && stat.unique <= 15 && header !== bestCatCol) {
      secondCatCol = header; break;
    }
  }

  if (secondCatCol && stats[secondCatCol]?.distribution) {
    const dist = stats[secondCatCol].distribution;
    const entries = Object.entries(dist).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const badge = document.getElementById('categoryChartBadge');
    if (badge) badge.textContent = secondCatCol;
    chartInstances.categoryChart = new Chart(categoryCtx2, {
      type: 'bar',
      data: { 
        labels: entries.map(e => e[0].length > 12 ? e[0].substring(0, 10) + '…' : e[0]), 
        datasets: [{ 
          label: 'Count',
          data: entries.map(e => e[1]), 
          backgroundColor: chartColors.slice(0, entries.length), 
          borderRadius: 4
        }] 
      },
      options: { 
        responsive: true, 
        maintainAspectRatio: false, 
        plugins: { legend: { display: false } },
        scales: {
          x: { 
            ticks: { color: colors.text, font: { size: 7 }, maxRotation: 30, minRotation: 0 },
            grid: { color: colors.grid }
          },
          y: { 
            ticks: { color: colors.text, font: { size: 7 } },
            grid: { color: colors.grid },
            beginAtZero: true
          }
        }
      }
    });
  } else {
    const badge = document.getElementById('categoryChartBadge');
    if (badge) badge.textContent = 'No Categories';
    chartInstances.categoryChart = new Chart(categoryCtx2, { 
      type: 'bar', 
      data: { labels: ['No Data'], datasets: [{ data: [0], backgroundColor: ['#94a3b8'] }] }, 
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } 
    });
  }

  renderCustomCharts();
}

// ============================================================
// DATA REPORT TAB
// ============================================================
function renderDataReport() {
  const container = document.getElementById('data-content');
  if (!container) return;
  
  // Show all sheets data
  let html = `
    <div class="data-report-grid">
      ${sheetInfo.map(sheet => {
        const data = dataCache[sheet.name] || [];
        const stats = sheet.stats || {};
        const numCols = Object.keys(stats).filter(k => stats[k].type === 'numeric');
        const totalValue = numCols.reduce((sum, col) => sum + (stats[col]?.sum || 0), 0);
        
        return `
          <div class="data-report-card" onclick="switchSheet('${sheet.name}')" style="cursor:pointer;">
            <div class="report-title"><i class="fas fa-table"></i> ${sheet.name}</div>
            <div class="report-value">${data.length}</div>
            <div class="report-desc">${numCols.length} numeric columns | Total: ${formatNumber(totalValue)}</div>
            <div class="report-desc" style="color:var(--text-muted);">Quality: ${sheet.qualityScore || 75}/100</div>
          </div>
        `;
      }).join('')}
    </div>
    <div style="margin-top:10px;">
      <div class="table-section">
        <div class="table-toolbar">
          <div class="search-group">
            <input type="text" id="dataSearchInput" placeholder="Search all data..." onkeyup="searchAllData()">
          </div>
          <span style="font-size:9px;color:var(--text-muted);">Total: ${Object.values(dataCache).reduce((sum, arr) => sum + (arr?.length || 0), 0)} records across ${sheetInfo.length} sheets</span>
        </div>
        <div class="table-wrap" style="max-height:400px;">
          <table>
            <thead id="dataReportHeader"></thead>
            <tbody id="dataReportBody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  
  container.innerHTML = html;
  renderAllDataTable();
}

function renderAllDataTable() {
  const allData = [];
  Object.keys(dataCache).forEach(sheetName => {
    const data = dataCache[sheetName] || [];
    data.forEach(item => {
      allData.push({ ...item, _sheet: sheetName });
    });
  });
  
  if (allData.length === 0) {
    document.getElementById('dataReportBody').innerHTML = '<tr><td style="text-align:center;padding:20px;">No data</td></tr>';
    return;
  }
  
  const headers = Object.keys(allData[0]).filter(h => h !== '_sheet').slice(0, 8);
  const headerHtml = `<tr><th>Sheet</th>${headers.map(h => `<th>${h}</th>`).join('')}</tr>`;
  document.getElementById('dataReportHeader').innerHTML = headerHtml;
  
  const bodyHtml = allData.slice(0, 50).map(row => `
    <tr>
      <td><span class="badge badge-info">${row._sheet}</span></td>
      ${headers.map(h => `<td>${String(row[h] || '').substring(0, 20)}</td>`).join('')}
    </tr>
  `).join('');
  document.getElementById('dataReportBody').innerHTML = bodyHtml;
}

function searchAllData() {
  const keyword = document.getElementById('dataSearchInput')?.value?.toLowerCase() || '';
  const allRows = document.querySelectorAll('#dataReportBody tr');
  allRows.forEach(row => {
    const text = row.textContent.toLowerCase();
    row.style.display = text.includes(keyword) ? '' : 'none';
  });
}

// ============================================================
// FORMS TAB
// ============================================================
function renderFormsList() {
  const container = document.getElementById('forms-content');
  if (!container) return;
  
  let html = `
    <div class="quick-actions">
      <button class="qa-btn primary" onclick="openFormBuilder()"><i class="fas fa-plus"></i> New Form</button>
      <button class="qa-btn success" onclick="exportFilteredData()"><i class="fas fa-file-excel"></i> Export</button>
    </div>
    <div class="forms-grid">
  `;
  
  if (savedForms.length === 0) {
    html += `<div style="text-align:center;padding:30px;color:var(--text-muted);grid-column:1/-1;">No forms saved yet. Create your first form!</div>`;
  } else {
    savedForms.forEach((form, index) => {
      const fields = form.fields.split('\n').filter(line => line.trim());
      html += `
        <div class="form-card" onclick="openForm('${form.id}')">
          <div class="form-name"><i class="fas fa-file-alt"></i> ${form.name}</div>
          <div class="form-meta">${fields.length} fields | ${new Date(form.createdAt).toLocaleDateString()}</div>
          <div class="form-actions">
            <button class="btn-edit" onclick="event.stopPropagation();editForm(${index})"><i class="fas fa-edit"></i> Edit</button>
            <button class="btn-delete" onclick="event.stopPropagation();deleteForm(${index})"><i class="fas fa-trash"></i></button>
          </div>
        </div>
      `;
    });
  }
  
  html += '</div>';
  container.innerHTML = html;
}

function openFormBuilder() {
  const modal = createModal('Form Builder Pro', `
    <p style="font-size:11px;color:var(--text-muted);margin-bottom:10px;">
      Buat form custom untuk Invoice, Surat Jalan, PO, Bidding, atau kebutuhan lainnya.
    </p>
    <div class="form-row">
      <div class="form-group">
        <label>Nama Form <span class="req">*</span></label>
        <input type="text" id="formName" placeholder="Invoice, Surat Jalan, PO...">
      </div>
      <div class="form-group">
        <label>Template</label>
        <select id="formTemplate" onchange="loadFormTemplate()">
          <option value="">-- Custom --</option>
          <option value="invoice">Invoice</option>
          <option value="suratjalan">Surat Jalan</option>
          <option value="po">Purchase Order</option>
          <option value="bidding">Data Bidding</option>
          <option value="contract">Kontrak</option>
        </select>
      </div>
    </div>
    <div class="form-group">
      <label>Fields <span class="req">*</span></label>
      <textarea id="formFields" rows="6" placeholder="Nama: text&#10;Tanggal: date&#10;Jumlah: number&#10;Status: select:Active,Inactive">Nama: text
Tanggal: date
Jumlah: number
Status: select:Active,Inactive,Pending</textarea>
      <small style="color:var(--text-muted);font-size:9px;">Format: label:type atau label:type:options (untuk select)</small>
    </div>
    <div class="form-actions">
      <button class="btn-save" onclick="saveFormBuilder()"><i class="fas fa-save"></i> Save</button>
      <button class="btn-success" onclick="generateFormPreview()"><i class="fas fa-eye"></i> Preview</button>
      <button class="btn-cancel" onclick="closeModal(this)">Cancel</button>
    </div>
    <div id="formPreview" style="margin-top:12px;display:none;background:var(--bg-hover);border-radius:8px;padding:12px;border:1px solid var(--border-color);"></div>
  `);
  
  modal.classList.add('show');
}

function loadFormTemplate() {
  const template = document.getElementById('formTemplate')?.value;
  const templates = {
    invoice: `Nomor Invoice: text\nTanggal Invoice: date\nNama Klien: text\nAlamat: text\nDeskripsi: text\nJumlah: number\nPajak: number\nTotal: number\nStatus: select:Draft,Confirmed,Paid`,
    suratjalan: `Nomor SJ: text\nTanggal: date\nNama Penerima: text\nAlamat: text\nDeskripsi: text\nJumlah: number\nDikirim Oleh: text\nStatus: select:Draft,Sent,Received`,
    po: `Nomor PO: text\nTanggal PO: date\nVendor: text\nAlamat: text\nDeskripsi: text\nJumlah: number\nHarga: number\nTotal: number\nStatus: select:Draft,Approved,Closed`,
    bidding: `Nomor Bidding: text\nTanggal: date\nNama Proyek: text\nKlien: text\nNilai Proyek: number\nStatus: select:Draft,Submitted,Won,Lost`,
    contract: `Nomor Kontrak: text\nTanggal Mulai: date\nTanggal Selesai: date\nPihak 1: text\nPihak 2: text\nNilai: number\nStatus: select:Draft,Active,Completed,Terminated`
  };
  
  const fields = document.getElementById('formFields');
  const name = document.getElementById('formName');
  if (template && templates[template]) {
    fields.value = templates[template];
    name.value = template.charAt(0).toUpperCase() + template.slice(1);
  }
}

function generateFormPreview() {
  const fieldsText = document.getElementById('formFields')?.value || '';
  const fields = fieldsText.split('\n').filter(line => line.trim());
  const preview = document.getElementById('formPreview');
  if (!preview) return;
  
  let html = '<div style="padding:12px;background:var(--bg-secondary);border-radius:8px;border:1px solid var(--border-color);">';
  html += '<h4 style="margin-bottom:10px;">Form Preview</h4>';
  
  fields.forEach(line => {
    const parts = line.split(':');
    const label = parts[0].trim();
    const type = parts[1] ? parts[1].trim() : 'text';
    const options = type.includes(':') ? type.split(':')[1] : '';
    const actualType = type.includes(':') ? type.split(':')[0] : type;
    
    html += `<div class="form-group">`;
    html += `<label>${label}</label>`;
    
    if (actualType === 'select' || actualType === 'dropdown') {
      html += `<select><option value="">-- Select --</option>`;
      const opts = options.split(',').map(o => o.trim());
      opts.forEach(o => html += `<option value="${o}">${o}</option>`);
      html += `</select>`;
    } else if (actualType === 'textarea') {
      html += `<textarea rows="2"></textarea>`;
    } else if (actualType === 'date') {
      html += `<input type="date">`;
    } else if (actualType === 'number') {
      html += `<input type="number">`;
    } else if (actualType === 'email') {
      html += `<input type="email">`;
    } else {
      html += `<input type="text">`;
    }
    html += `</div>`;
  });
  
  html += `<div style="margin-top:10px;display:flex;gap:6px;">
    <button class="btn-save">Submit</button>
    <button class="btn-cancel">Cancel</button>
  </div>`;
  html += '</div>';
  
  preview.innerHTML = html;
  preview.style.display = 'block';
}

function saveFormBuilder() {
  const name = document.getElementById('formName')?.value.trim();
  const fields = document.getElementById('formFields')?.value;
  
  if (!name) {
    showToast('<i class="fas fa-exclamation-circle"></i> Nama form wajib diisi', 'error');
    return;
  }
  
  if (!fields.trim()) {
    showToast('<i class="fas fa-exclamation-circle"></i> Fields wajib diisi', 'error');
    return;
  }
  
  const form = {
    id: Date.now(),
    name: name,
    fields: fields,
    createdAt: new Date().toISOString()
  };
  
  savedForms.push(form);
  localStorage.setItem('savedForms', JSON.stringify(savedForms));
  renderFormsList();
  closeModal(document.querySelector('.modal-overlay.show'));
  showToast(`<i class="fas fa-check-circle"></i> Form "${name}" saved!`, 'success');
}

function deleteForm(index) {
  if (confirm('Delete this form?')) {
    savedForms.splice(index, 1);
    localStorage.setItem('savedForms', JSON.stringify(savedForms));
    renderFormsList();
    showToast('<i class="fas fa-check-circle"></i> Form deleted', 'success');
  }
}

function editForm(index) {
  const form = savedForms[index];
  if (!form) return;
  
  // Open form builder with existing data
  openFormBuilder();
  document.getElementById('formName').value = form.name;
  document.getElementById('formFields').value = form.fields;
  
  // Remove old form
  savedForms.splice(index, 1);
  localStorage.setItem('savedForms', JSON.stringify(savedForms));
  renderFormsList();
}

function openForm(formId) {
  const form = savedForms.find(f => f.id === formId);
  if (!form) return;
  
  const fields = form.fields.split('\n').filter(line => line.trim());
  let html = `<h3 style="margin-bottom:10px;">${form.name}</h3>`;
  
  fields.forEach(line => {
    const parts = line.split(':');
    const label = parts[0].trim();
    const type = parts[1] ? parts[1].trim() : 'text';
    const options = type.includes(':') ? type.split(':')[1] : '';
    const actualType = type.includes(':') ? type.split(':')[0] : type;
    
    html += `<div class="form-group"><label>${label}</label>`;
    if (actualType === 'select' || actualType === 'dropdown') {
      html += `<select><option value="">-- Select --</option>`;
      const opts = options.split(',').map(o => o.trim());
      opts.forEach(o => html += `<option value="${o}">${o}</option>`);
      html += `</select>`;
    } else if (actualType === 'textarea') {
      html += `<textarea rows="2"></textarea>`;
    } else if (actualType === 'date') {
      html += `<input type="date">`;
    } else if (actualType === 'number') {
      html += `<input type="number">`;
    } else {
      html += `<input type="text">`;
    }
    html += `</div>`;
  });
  
  html += `<div style="margin-top:10px;display:flex;gap:6px;">
    <button class="btn-save" onclick="showToast('Form submitted!','success');closeModal(this)">Submit</button>
    <button class="btn-cancel" onclick="closeModal(this)">Close</button>
  </div>`;
  
  const modal = createModal(form.name, html);
  modal.classList.add('show');
}

// ============================================================
// ANALYTICS TAB
// ============================================================
function renderAnalytics() {
  const container = document.getElementById('analytics-content');
  if (!container) return;
  
  const sheet = sheetInfo.find(s => s.name === currentSheet);
  if (!sheet) {
    container.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text-muted);">Select a sheet first</div>';
    return;
  }
  
  const stats = sheet.stats || {};
  const numCols = Object.keys(stats).filter(k => stats[k].type === 'numeric');
  const textCols = Object.keys(stats).filter(k => stats[k].type === 'text');
  const profile = sheet.profile || {};
  
  let html = `
    <div class="summary-grid">
      <div class="summary-card"><div class="summary-title">Total Records</div><div class="summary-value">${filteredData.length}</div></div>
      <div class="summary-card"><div class="summary-title">Numeric Columns</div><div class="summary-value">${numCols.length}</div></div>
      <div class="summary-card"><div class="summary-title">Text Columns</div><div class="summary-value">${textCols.length}</div></div>
      <div class="summary-card"><div class="summary-title">Quality Score</div><div class="summary-value">${sheet.qualityScore || 75}/100</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;">
      <div class="chart-card">
        <div class="chart-header"><h4>Performance Metrics</h4></div>
        <div class="chart-wrapper" style="height:200px;"><canvas id="analyticsChart1"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-header"><h4>Data Quality</h4></div>
        <div class="chart-wrapper" style="height:200px;"><canvas id="analyticsChart2"></canvas></div>
      </div>
    </div>
  `;
  
  container.innerHTML = html;
  
  // Render analytics charts
  const colors = getChartColors();
  
  // Chart 1 - Numeric Distribution
  const ctx1 = document.getElementById('analyticsChart1');
  if (ctx1) {
    const ctx1_2 = ctx1.getContext('2d');
    if (chartInstances.analytics1) chartInstances.analytics1.destroy();
    
    const topNums = numCols.slice(0, 5);
    chartInstances.analytics1 = new Chart(ctx1_2, {
      type: 'radar',
      data: {
        labels: topNums,
        datasets: [{
          label: 'Avg Value',
          data: topNums.map(col => stats[col]?.average || 0),
          backgroundColor: 'rgba(59, 130, 246, 0.2)',
          borderColor: '#3b82f6',
          pointBackgroundColor: '#3b82f6',
          pointRadius: 4
        }, {
          label: 'Max Value',
          data: topNums.map(col => stats[col]?.max || 0),
          backgroundColor: 'rgba(245, 158, 11, 0.2)',
          borderColor: '#f59e0b',
          pointBackgroundColor: '#f59e0b',
          pointRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: { color: colors.text, font: { size: 9 } }
          }
        },
        scales: {
          r: {
            grid: { color: colors.grid },
            pointLabels: { color: colors.text, font: { size: 8 } },
            ticks: { color: colors.text, display: false }
          }
        }
      }
    });
  }
  
  // Chart 2 - Data Quality
  const ctx2 = document.getElementById('analyticsChart2');
  if (ctx2) {
    const ctx2_2 = ctx2.getContext('2d');
    if (chartInstances.analytics2) chartInstances.analytics2.destroy();
    
    const completeness = profile.completeness || {};
    const compEntries = Object.entries(completeness).slice(0, 8);
    
    chartInstances.analytics2 = new Chart(ctx2_2, {
      type: 'bar',
      data: {
        labels: compEntries.map(([k]) => k.length > 10 ? k.substring(0, 8) + '…' : k),
        datasets: [{
          label: 'Completeness %',
          data: compEntries.map(([,v]) => v * 100),
          backgroundColor: compEntries.map(([,v]) => v > 0.8 ? 'rgba(34, 197, 94, 0.7)' : v > 0.5 ? 'rgba(245, 158, 11, 0.7)' : 'rgba(239, 68, 68, 0.7)'),
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: {
            ticks: { color: colors.text, font: { size: 7 }, maxRotation: 30, minRotation: 0 },
            grid: { color: colors.grid }
          },
          y: {
            ticks: { color: colors.text, font: { size: 7 }, callback: v => v + '%' },
            grid: { color: colors.grid },
            beginAtZero: true,
            max: 100
          }
        }
      }
    });
  }
}

// ============================================================
// SEARCH & SORT
// ============================================================
function searchData() {
  const input = document.getElementById('searchInput');
  if (!input) return;
  const keyword = input.value.toLowerCase().trim();
  const data = dataCache[currentSheet] || [];
  filteredData = keyword ? data.filter(item => 
    Object.values(item).some(val => String(val).toLowerCase().includes(keyword))
  ) : [...data];
  currentPage = 1;
  renderTable(currentSheet);
  const recordCount = document.getElementById('recordCount');
  if (recordCount) recordCount.textContent = `${filteredData.length} records`;
}

function sortTable(column) {
  filteredData.sort((a, b) => {
    const valA = a[column] !== undefined ? a[column] : '';
    const valB = b[column] !== undefined ? b[column] : '';
    if (typeof valA === 'number' && typeof valB === 'number') return valA - valB;
    return String(valA).localeCompare(String(valB));
  });
  renderTable(currentSheet);
}

// ============================================================
// PAGINATION
// ============================================================
function renderPagination(totalItems) {
  const paginationBar = document.getElementById('paginationBar');
  if (!paginationBar) return;
  
  const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);
  if (totalPages <= 1) { paginationBar.innerHTML = ''; return; }
  
  const start = (currentPage - 1) * ITEMS_PER_PAGE + 1;
  const end = Math.min(currentPage * ITEMS_PER_PAGE, totalItems);
  
  let html = `<div class="info">${start}-${end} of ${totalItems}</div><div class="pages">`;
  html += `<button onclick="goToPage(${currentPage - 1})" ${currentPage === 1 ? 'disabled' : ''}><i class="fas fa-angle-left"></i></button>`;
  
  const maxV = 5;
  let startP = Math.max(1, currentPage - Math.floor(maxV / 2));
  let endP = Math.min(totalPages, startP + maxV - 1);
  if (endP - startP < maxV - 1) startP = Math.max(1, endP - maxV + 1);
  
  for (let i = startP; i <= endP; i++) {
    html += `<button onclick="goToPage(${i})" class="${i === currentPage ? 'active' : ''}">${i}</button>`;
  }
  html += `<button onclick="goToPage(${currentPage + 1})" ${currentPage === totalPages ? 'disabled' : ''}><i class="fas fa-angle-right"></i></button></div>`;
  paginationBar.innerHTML = html;
}

function goToPage(page) {
  const totalPages = Math.ceil(filteredData.length / ITEMS_PER_PAGE);
  if (page < 1 || page > totalPages) return;
  currentPage = page;
  renderTable(currentSheet);
}

// ============================================================
// EXPORT FUNCTIONS
// ============================================================
function openExportModal() {
  const modal = createModal('Export Data', `
    <p style="font-size:12px;color:var(--text-secondary);margin-bottom:8px;">
      Export <strong>${currentSheet}</strong>
    </p>
    <div class="export-options">
      <div class="export-option" onclick="exportPDFReport();closeModal(this)">
        <span class="export-icon"><i class="fas fa-file-pdf"></i></span>
        <div class="export-label">PDF Report</div>
        <div class="export-desc">Laporan lengkap</div>
      </div>
      <div class="export-option" onclick="exportFilteredData();closeModal(this)">
        <span class="export-icon"><i class="fas fa-file-excel"></i></span>
        <div class="export-label">CSV Data</div>
        <div class="export-desc">Data terfilter</div>
      </div>
      <div class="export-option" onclick="exportImage();closeModal(this)">
        <span class="export-icon"><i class="fas fa-image"></i></span>
        <div class="export-label">Dashboard Image</div>
        <div class="export-desc">Screenshot PNG</div>
      </div>
      <div class="export-option" onclick="exportDataJSON();closeModal(this)">
        <span class="export-icon"><i class="fas fa-code"></i></span>
        <div class="export-label">JSON Data</div>
        <div class="export-desc">Format JSON</div>
      </div>
      <div class="export-option" onclick="exportHTML();closeModal(this)">
        <span class="export-icon"><i class="fas fa-globe"></i></span>
        <div class="export-label">HTML</div>
        <div class="export-desc">Laporan HTML</div>
      </div>
    </div>
    <div class="form-actions">
      <button type="button" class="btn-cancel" onclick="closeModal(this)">Close</button>
    </div>
  `);
  modal.classList.add('show');
}

function closeExportModal() {
  const modal = document.querySelector('.modal-overlay.show');
  if (modal) closeModal(modal);
}

async function exportPDFReport() {
  showToast('<i class="fas fa-file-pdf"></i> Generating report...', 'info');
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    let y = 15;
    
    doc.setFontSize(20); doc.setFont(undefined, 'bold'); doc.setTextColor(59, 130, 246);
    doc.text('Data Analysis Report', pageWidth / 2, y, { align: 'center' }); y += 10;
    doc.setFontSize(11); doc.setFont(undefined, 'normal'); doc.setTextColor(51, 65, 85);
    doc.text(`Sheet: ${currentSheet}`, pageWidth / 2, y, { align: 'center' }); y += 6;
    doc.text(`Generated: ${new Date().toLocaleString('id-ID')}`, pageWidth / 2, y, { align: 'center' }); y += 8;
    doc.setDrawColor(226, 232, 240); doc.line(14, y, pageWidth - 14, y); y += 8;
    
    doc.setFontSize(12); doc.setFont(undefined, 'bold');
    doc.text('Data Summary', 14, y); y += 7;
    doc.setFontSize(9); doc.setFont(undefined, 'normal');
    doc.text(`Total Records: ${filteredData.length}`, 14, y); y += 5;
    doc.text(`Columns: ${Object.keys(filteredData[0] || {}).length}`, 14, y); y += 8;
    
    const headers = Object.keys(filteredData[0] || {}).slice(0, 8);
    const tableData = filteredData.slice(0, 15).map(row => headers.map(h => String(row[h] || '').substring(0, 20)));
    doc.autoTable({
      head: [headers],
      body: tableData,
      startY: y,
      styles: { fontSize: 7, cellPadding: 2 },
      headStyles: { fillColor: [59, 130, 246], fontSize: 7 }
    });
    
    doc.save(`${currentSheet}_Report.pdf`);
    showToast('<i class="fas fa-check-circle"></i> Report exported!', 'success');
  } catch (error) {
    showToast('<i class="fas fa-exclamation-circle"></i> PDF export failed: ' + error.message, 'error');
  }
}

function exportFilteredData() {
  showToast('<i class="fas fa-file-excel"></i> Exporting data...', 'info');
  try {
    const data = filteredData;
    if (data.length === 0) {
      showToast('<i class="fas fa-exclamation-circle"></i> No data to export', 'error');
      return;
    }
    
    const headers = Object.keys(data[0]);
    const csvRows = [headers.join(',')];
    data.forEach(row => {
      const values = headers.map(h => {
        const val = row[h];
        const str = String(val ?? '').replace(/"/g, '""');
        return str.includes(',') || str.includes('"') || str.includes('\n') ? `"${str}"` : str;
      });
      csvRows.push(values.join(','));
    });
    
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
    const link = document.createElement('a');
    link.download = `${currentSheet}_data.csv`;
    link.href = URL.createObjectURL(blob);
    link.click();
    showToast(`<i class="fas fa-check-circle"></i> ${data.length} records exported!`, 'success');
  } catch (error) {
    showToast('<i class="fas fa-exclamation-circle"></i> Export failed: ' + error.message, 'error');
  }
}

async function exportImage() {
  showToast('<i class="fas fa-image"></i> Capturing dashboard...', 'info');
  try {
    const canvas = await html2canvas(document.getElementById('appBody'), { 
      scale: 2, 
      backgroundColor: appContainer.classList.contains('dark') ? '#0f172a' : '#f1f5f9', 
      useCORS: true, 
      logging: false 
    });
    const link = document.createElement('a');
    link.download = `${currentSheet}_dashboard.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('<i class="fas fa-check-circle"></i> Image exported!', 'success');
  } catch (error) { 
    showToast('<i class="fas fa-exclamation-circle"></i> Image export failed', 'error'); 
  }
}

function exportDataJSON() {
  showToast('<i class="fas fa-code"></i> Exporting JSON...', 'info');
  try {
    const blob = new Blob([JSON.stringify(filteredData, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.download = `${currentSheet}_data.json`;
    link.href = URL.createObjectURL(blob);
    link.click();
    showToast('<i class="fas fa-check-circle"></i> JSON exported!', 'success');
  } catch (error) { 
    showToast('<i class="fas fa-exclamation-circle"></i> JSON export failed', 'error'); 
  }
}

function exportHTML() {
  showToast('<i class="fas fa-globe"></i> Exporting HTML...', 'info');
  try {
    const htmlContent = `
<!DOCTYPE html>
<html>
<head><title>${currentSheet} Report</title>
<style>body{font-family:Arial;padding:20px;}table{border-collapse:collapse;width:100%;}th,td{border:1px solid #ddd;padding:8px;text-align:left;}th{background:#3b82f6;color:#fff;}</style>
</head>
<body>
<h1>${currentSheet} - Data Report</h1>
<p>Generated: ${new Date().toLocaleString()}</p>
<p>Total Records: ${filteredData.length}</p>
<table>
<thead><tr>${Object.keys(filteredData[0] || {}).slice(0, 10).map(h => `<th>${h}</th>`).join('')}</tr></thead>
<tbody>
${filteredData.slice(0, 100).map(row => `<tr>${Object.values(row).slice(0, 10).map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}
</tbody>
</table>
</body>
</html>`;
    
    const blob = new Blob([htmlContent], { type: 'text/html' });
    const link = document.createElement('a');
    link.download = `${currentSheet}_report.html`;
    link.href = URL.createObjectURL(blob);
    link.click();
    showToast('<i class="fas fa-check-circle"></i> HTML exported!', 'success');
  } catch (error) { 
    showToast('<i class="fas fa-exclamation-circle"></i> HTML export failed', 'error'); 
  }
}

// ============================================================
// HELPERS
// ============================================================
function formatNumber(num) {
  if (typeof num !== 'number' || isNaN(num)) return num || '0';
  if (num >= 1000000) return (num/1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num/1000).toFixed(1) + 'K';
  return Number.isInteger(num) ? num.toString() : num.toFixed(1);
}

function refreshData() {
  if (isLoading) return;
  loadingScreen.classList.remove('hidden');
  loadAllData();
}

// ============================================================
// INIT - Expose functions to global scope
// ============================================================
window.openApp = openApp;
window.closeApp = closeApp;
window.toggleTheme = toggleTheme;
window.showHelp = showHelp;
window.refreshData = refreshData;
window.switchSheet = switchSheet;
window.renderDashboard = renderDashboard;
window.renderTable = renderTable;
window.renderDataReport = renderDataReport;
window.renderAnalytics = renderAnalytics;
window.renderFormsList = renderFormsList;
window.searchData = searchData;
window.searchAllData = searchAllData;
window.sortTable = sortTable;
window.goToPage = goToPage;
window.openAddModal = openAddModal;
window.saveNewRecord = saveNewRecord;
window.editRecord = editRecord;
window.updateRecord = updateRecord;
window.deleteItem = deleteItem;
window.startCellEdit = startCellEdit;
window.handleCellEditKey = handleCellEditKey;
window.saveCellEdit = saveCellEdit;
window.cancelCellEdit = cancelCellEdit;
window.openFormulaModal = openFormulaModal;
window.insertFormulaRef = insertFormulaRef;
window.updateFormulaPreview = updateFormulaPreview;
window.applyFormula = applyFormula;
window.openChartModal = openChartModal;
window.createCustomChart = createCustomChart;
window.removeCustomChart = removeCustomChart;
window.openFormBuilder = openFormBuilder;
window.loadFormTemplate = loadFormTemplate;
window.generateFormPreview = generateFormPreview;
window.saveFormBuilder = saveFormBuilder;
window.deleteForm = deleteForm;
window.editForm = editForm;
window.openForm = openForm;
window.openExportModal = openExportModal;
window.closeExportModal = closeExportModal;
window.exportPDFReport = exportPDFReport;
window.exportFilteredData = exportFilteredData;
window.exportImage = exportImage;
window.exportDataJSON = exportDataJSON;
window.exportHTML = exportHTML;
window.createModal = createModal;
window.closeModal = closeModal;
window.formatNumber = formatNumber;
window.updateLoading = updateLoading;
window.sleep = sleep;

// ============================================================
// THEME INIT
// ============================================================
if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
  isDark = true;
  appContainer.classList.add('dark');
  const themeBtn = document.querySelector('#themeBtn i');
  if (themeBtn) themeBtn.className = 'fas fa-sun';
}
