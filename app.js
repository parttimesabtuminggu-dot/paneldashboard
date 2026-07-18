// ============================================================
// SMART DASHBOARD PRO - COMPLETE APP
// ============================================================

// ============================================================
// CONFIGURATION
// ============================================================
const API_URL = "https://script.google.com/macros/s/AKfycbxZKsVhpZjs2yRf_UPAaOVGDrBbih_Szm4jJ-B_bR16tOFDgBx9mBOLsu1tSdwXJojgmg/exec";
const APP_CONFIG = {
    name: 'Smart Insights Pro',
    version: '2.0.0',
    itemsPerPage: 15,
    darkMode: localStorage.getItem('darkMode') === 'true'
};

const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6', '#f97316', '#8b5cf6'];
const FILTER_OPERATORS = ['==', '!=', '>', '<', '>=', '<=', 'contains', 'starts_with', 'ends_with'];

// ============================================================
// STATE
// ============================================================
let sheetInfo = [];
let currentSheet = '';
let dataCache = {};
let filteredData = [];
let currentPage = 1;
let calculatedColumns = [];
let customCharts = [];
let chartInstances = {};
let isLoading = false;
let savedForms = [];
let editingCell = null;
let editingRowId = null;
let editingHeader = null;
let currentStep = -1;

// ============================================================
// DOM HELPERS
// ============================================================
function $(id) { return document.getElementById(id); }
function $$(sel) { return document.querySelectorAll(sel); }
function qs(sel) { return document.querySelector(sel); }

// ============================================================
// TOAST SYSTEM
// ============================================================
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = message;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// ============================================================
// LOADING SYSTEM
// ============================================================
function updateLoading(progress, detail, stepIndex = -1) {
    const pb = document.getElementById('progressBar');
    const pt = document.getElementById('progressText');
    const pd = document.getElementById('progressDetail');
    if (pb) pb.style.width = progress + '%';
    if (pt) pt.textContent = progress + '%';
    if (pd) pd.textContent = detail;
    if (stepIndex >= 0) {
        currentStep = stepIndex;
        const steps = document.querySelectorAll('.progress-steps .step');
        steps.forEach((step, idx) => {
            step.classList.remove('active', 'done');
            if (idx < stepIndex) {
                step.classList.add('done');
                step.innerHTML = step.innerHTML.replace('<i class="fas fa-circle"></i>', '<i class="fas fa-check-circle"></i>');
            } else if (idx === stepIndex) {
                step.classList.add('active');
            }
        });
    }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ============================================================
// THEME
// ============================================================
function toggleTheme() {
    const container = document.getElementById('appContainer');
    const isDark = container.classList.toggle('dark');
    const btn = document.querySelector('#themeBtn i');
    if (btn) btn.className = isDark ? 'fas fa-sun' : 'fas fa-moon';
    localStorage.setItem('darkMode', isDark);
    updateChartColors();
}

function getChartColors() {
    const isDark = document.getElementById('appContainer')?.classList.contains('dark') || false;
    return { text: isDark ? '#cbd5e1' : '#334155', grid: isDark ? '#334155' : '#e2e8f0', bg: isDark ? '#1e293b' : '#ffffff' };
}

function updateChartColors() {
    const colors = getChartColors();
    Object.values(chartInstances).forEach(chart => {
        if (chart) {
            if (chart.options.scales?.x) { chart.options.scales.x.ticks.color = colors.text; chart.options.scales.x.grid.color = colors.grid; }
            if (chart.options.scales?.y) { chart.options.scales.y.ticks.color = colors.text; chart.options.scales.y.grid.color = colors.grid; }
            if (chart.options.plugins?.legend) chart.options.plugins.legend.labels.color = colors.text;
            chart.update();
        }
    });
}

// ============================================================
// FORMAT HELPERS
// ============================================================
function formatNumber(num) {
    if (typeof num !== 'number' || isNaN(num)) return num || '0';
    if (num >= 1000000) return (num/1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num/1000).toFixed(1) + 'K';
    return Number.isInteger(num) ? num.toString() : num.toFixed(1);
}

function formatCurrency(num) {
    if (typeof num !== 'number' || isNaN(num)) return num || '0';
    if (num >= 1000000000) return `Rp ${(num/1000000000).toFixed(1)} M`;
    if (num >= 1000000) return `Rp ${(num/1000000).toFixed(1)} Jt`;
    if (num >= 1000) return `Rp ${(num/1000).toFixed(1)} Rb`;
    return `Rp ${Math.round(num).toLocaleString('id-ID')}`;
}

function formatDate(d) {
    if (!d) return '-';
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return d;
    return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function truncateText(text, maxLen = 25) {
    if (!text) return '';
    const str = String(text);
    return str.length <= maxLen ? str : str.substring(0, maxLen - 3) + '…';
}

// ============================================================
// FORMULA EVALUATOR
// ============================================================
function evaluateFormulaOnRow(formula, row) {
    try {
        let processed = formula;
        const matches = formula.match(/\[([^\]]+)\]/g) || [];
        matches.forEach(ref => {
            const col = ref.replace(/[\[\]]/g, '');
            const val = row[col] !== undefined ? row[col] : 0;
            const safe = typeof val === 'string' ? `"${val.replace(/"/g, '\\"')}"` : val;
            processed = processed.replace(ref, safe);
        });
        return Function('"use strict"; return (' + processed + ')')();
    } catch (e) {
        return '#ERROR';
    }
}

// ============================================================
// MODAL SYSTEM
// ============================================================
function createModal(title, content) {
    const container = document.getElementById('modals-container');
    if (!container) return;
    const existing = container.querySelector('.modal-overlay.show');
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
    container.appendChild(overlay);
    return overlay;
}

function closeModal(el) {
    const overlay = el?.closest ? el.closest('.modal-overlay') : document.querySelector('.modal-overlay.show');
    if (overlay) {
        overlay.classList.remove('show');
        setTimeout(() => overlay.remove(), 300);
    }
}

// ============================================================
// SAFE FETCH
// ============================================================
async function safeFetch(url, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
        const response = await fetch(url, {
            ...options,
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', ...options.headers }
        });
        clearTimeout(timeout);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = await response.text();
        try { return JSON.parse(text); } catch (e) { return { status: 'error', message: 'Invalid response' }; }
    } catch (error) {
        clearTimeout(timeout);
        if (error.name === 'AbortError') throw new Error('Request timeout');
        throw error;
    }
}

// ============================================================
// APP CONTROL
// ============================================================
document.getElementById('launchBtn')?.addEventListener('click', openApp);

async function openApp() {
    if (isLoading) return;
    document.getElementById('appOverlay').classList.add('show');
    document.body.style.overflow = 'hidden';
    document.getElementById('loadingScreen').classList.remove('hidden');
    await loadAllData();
}

function closeApp() {
    document.getElementById('appOverlay').classList.remove('show');
    document.body.style.overflow = '';
}

// Tab switching
document.addEventListener('click', function(e) {
    const btn = e.target.closest('.tab-btn');
    if (btn) {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        document.getElementById('tab-' + tab).classList.add('active');
        if (tab === 'data') renderDataReport();
        if (tab === 'analytics') renderAnalytics();
        if (tab === 'forms') renderFormsList();
        if (tab === 'settings') renderSettings();
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modals = document.querySelectorAll('.modal-overlay.show');
        modals.forEach(m => m.classList.remove('show'));
        if (editingCell) cancelCellEdit();
        if (!modals.length && document.getElementById('appOverlay').classList.contains('show')) closeApp();
    }
    if (e.key === 'Enter' && editingCell) {
        e.preventDefault();
        const input = editingCell.querySelector('.editable-input');
        const select = editingCell.querySelector('.editable-select');
        if (input) saveCellEdit(editingRowId, editingHeader, input.value);
        if (select) saveCellEdit(editingRowId, editingHeader, select.value);
    }
});

function showHelp() {
    showToast('<i class="fas fa-info-circle"></i> Double-click cell to edit | Enter to save | Escape to cancel', 'info');
}

// ============================================================
// LOAD ALL DATA
// ============================================================
async function loadAllData() {
    isLoading = true;
    try {
        updateLoading(5, 'Initializing...', 0);
        await sleep(300);
        
        updateLoading(15, 'Connecting to server...', 1);
        await sleep(300);
        
        updateLoading(25, 'Detecting sheets...', 2);
        const detect = await safeFetch(`${API_URL}?action=detect`);
        if (detect.status === 'error') throw new Error(detect.message);
        sheetInfo = detect.data.sheets;
        await sleep(300);
        
        updateLoading(50, `Loading ${sheetInfo.length} sheets...`, 3);
        const allData = await safeFetch(`${API_URL}?action=all`);
        if (allData.status === 'success') {
            Object.keys(allData.data).forEach(name => {
                dataCache[name] = allData.data[name] || [];
            });
        }
        await sleep(300);
        
        updateLoading(75, 'Building dashboard...', 4);
        buildSheetSelector();
        if (sheetInfo.length > 0) {
            currentSheet = sheetInfo[0].name;
            filteredData = [...(dataCache[currentSheet] || [])];
            renderDashboard(currentSheet);
        }
        await sleep(300);
        
        updateLoading(90, 'Loading forms...', 5);
        try {
            savedForms = JSON.parse(localStorage.getItem('savedForms')) || [];
            renderFormsList();
        } catch (e) { savedForms = []; }
        await sleep(300);
        
        updateLoading(100, 'Ready!', 6);
        await sleep(500);
        document.getElementById('loadingScreen').classList.add('hidden');
        showToast('<i class="fas fa-check-circle"></i> Dashboard ready!', 'success');
    } catch (error) {
        showToast('<i class="fas fa-exclamation-circle"></i> Error: ' + error.message, 'error');
        document.getElementById('loadingScreen').classList.add('hidden');
    }
    isLoading = false;
}

// ============================================================
// SHEET SELECTOR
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
    const total = Object.values(dataCache).reduce((s, a) => s + (a?.length || 0), 0);
    const notif = document.getElementById('notifCount');
    if (notif) notif.textContent = total;
}

function switchSheet(name) {
    if (isLoading) return;
    currentSheet = name;
    currentPage = 1;
    calculatedColumns = [];
    customCharts = [];
    document.querySelectorAll('.sheet-btn').forEach(b => b.classList.toggle('active', b.dataset.sheet === name));
    filteredData = [...(dataCache[name] || [])];
    renderDashboard(name);
    showToast(`<i class="fas fa-table"></i> Switched to ${name}`, 'info');
}

// ============================================================
// RENDER DASHBOARD
// ============================================================
function renderDashboard(sheetName) {
    const sheet = sheetInfo.find(s => s.name === sheetName);
    if (!sheet) return;
    const container = document.getElementById('dashboard-content');
    if (!container) return;
    
    container.innerHTML = `
        <div class="stats-row" id="statsRow"></div>
        <div class="summary-grid" id="summaryGrid"></div>
        <div class="charts-grid" id="chartsGrid">
            <div class="chart-card"><div class="chart-header"><h4><i class="fas fa-chart-pie"></i> Distribution</h4><span class="chart-badge" id="mainChartBadge">Auto</span></div><div class="chart-wrapper"><canvas id="mainChart"></canvas></div></div>
            <div class="chart-card"><div class="chart-header"><h4><i class="fas fa-project-diagram"></i> Relationship</h4><span class="chart-badge" id="trendChartBadge">Auto</span></div><div class="chart-wrapper"><canvas id="trendChart"></canvas></div></div>
            <div class="chart-card"><div class="chart-header"><h4><i class="fas fa-chart-bar"></i> Categories</h4><span class="chart-badge" id="categoryChartBadge">Auto</span></div><div class="chart-wrapper"><canvas id="categoryChart"></canvas></div></div>
        </div>
        <div class="quick-actions">
            <button class="qa-btn primary" onclick="openAddModal()"><i class="fas fa-plus"></i> Add</button>
            <button class="qa-btn success" onclick="openFormulaModal()"><i class="fas fa-calculator"></i> Formula</button>
            <button class="qa-btn warning" onclick="openChartModal()"><i class="fas fa-chart-bar"></i> Chart</button>
            <button class="qa-btn" onclick="openFormBuilder()"><i class="fas fa-file-alt"></i> Form</button>
            <button class="qa-btn" onclick="exportPDFReport()"><i class="fas fa-file-pdf"></i> PDF</button>
            <button class="qa-btn" onclick="exportFilteredData()"><i class="fas fa-file-excel"></i> CSV</button>
        </div>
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
                <span class="hint"><i class="fas fa-mouse-pointer"></i> Double-click to edit</span>
            </div>
            <div class="table-wrap">
                <table><thead id="tableHeader"></thead><tbody id="tableBody"><tr><td colspan="5" style="text-align:center;padding:20px;color:var(--text-muted);"><i class="fas fa-spinner fa-spin" style="font-size:14px;display:block;margin-bottom:4px;"></i>Loading data...</td></tr></tbody></table>
            </div>
            <div class="pagination-bar" id="paginationBar"></div>
        </div>
    `;
    
    renderStats(sheet);
    renderSummary(sheet);
    renderTable(sheetName);
    renderCharts(sheetName);
    const rc = document.getElementById('recordCount');
    if (rc) rc.textContent = `${filteredData.length} records`;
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
    const row = document.getElementById('statsRow');
    if (!row) return;
    
    let html = `
        <div class="stat-item"><div class="stat-number">${data.length}</div><div class="stat-label"><i class="fas fa-database"></i> Records</div></div>
        <div class="stat-item"><div class="stat-number">${headers.length + calculatedColumns.length}</div><div class="stat-label"><i class="fas fa-columns"></i> Columns</div></div>
    `;
    const comp = Object.values(profile.completeness || {});
    const avg = comp.length > 0 ? comp.reduce((a,b) => a+b, 0) / comp.length : 0;
    html += `<div class="stat-item"><div class="stat-number">${Math.round(avg * 100)}%</div><div class="stat-label"><i class="fas fa-check-circle"></i> Completeness</div></div>`;
    let best = null;
    for (const [h, s] of Object.entries(stats)) {
        if (s.type === 'numeric' && s.count > 0 && (!best || s.count > best.stat.count)) best = { header: h, stat: s };
    }
    if (best) {
        const name = best.header.length > 10 ? best.header.substring(0,8) + '…' : best.header;
        html += `
            <div class="stat-item"><div class="stat-number">${formatNumber(best.stat.average)}</div><div class="stat-label"><i class="fas fa-chart-line"></i> Avg ${name}</div></div>
            <div class="stat-item"><div class="stat-number">${formatNumber(best.stat.sum)}</div><div class="stat-label"><i class="fas fa-coins"></i> Total ${name}</div></div>
        `;
    }
    row.innerHTML = html;
}

function renderSummary(sheet) {
    const stats = sheet.stats || {};
    const grid = document.getElementById('summaryGrid');
    if (!grid) return;
    let html = '';
    const numCols = Object.keys(stats).filter(k => stats[k].type === 'numeric');
    numCols.slice(0, 4).forEach(col => {
        const s = stats[col];
        if (s && s.count > 0) {
            html += `
                <div class="summary-card">
                    <div class="summary-title">${col}</div>
                    <div class="summary-value">${formatNumber(s.average)}</div>
                    <div class="summary-desc">Min: ${formatNumber(s.min)} | Max: ${formatNumber(s.max)}</div>
                </div>
            `;
        }
    });
    const score = sheet.qualityScore || 75;
    html += `
        <div class="summary-card" style="border-left:4px solid ${score > 70 ? 'var(--green)' : score > 40 ? 'var(--orange)' : 'var(--red)'};">
            <div class="summary-title">Quality Score</div>
            <div class="summary-value">${score}/100</div>
            <div class="summary-desc">${score > 70 ? '✅ Good' : score > 40 ? '⚠️ Needs improvement' : '❌ Poor'}</div>
        </div>
    `;
    grid.innerHTML = html || '<div class="summary-card"><div class="summary-title">No data</div></div>';
}

// ============================================================
// RENDER TABLE WITH EDITING
// ============================================================
function renderTable(sheetName) {
    const data = filteredData;
    const sheet = sheetInfo.find(s => s.name === sheetName);
    const base = sheet?.headers || [];
    const headers = [...base, ...calculatedColumns.map(c => c.as)];
    const tbody = document.getElementById('tableBody');
    const thead = document.getElementById('tableHeader');
    if (!tbody || !thead) return;
    
    if (headers.length === 0 || data.length === 0) {
        tbody.innerHTML = `<tr><td style="text-align:center;padding:20px;color:var(--text-muted);">No data</td></tr>`;
        thead.innerHTML = '';
        renderPagination(0);
        return;
    }
    
    let hhtml = '<tr>';
    headers.slice(0, 10).forEach(h => {
        const short = h.length > 15 ? h.substring(0,12) + '…' : h;
        const isCalc = calculatedColumns.some(c => c.as === h);
        hhtml += `<th class="${isCalc ? 'is-calculated' : ''}" onclick="sortTable('${h}')" title="${h}">
            ${isCalc ? '<i class="fas fa-calculator" style="font-size:8px;margin-right:3px;"></i>' : ''}${short} <i class="fas fa-sort" style="font-size:7px;"></i>
        </th>`;
    });
    hhtml += '<th>Actions</th></tr>';
    thead.innerHTML = hhtml;
    
    const start = (currentPage - 1) * APP_CONFIG.itemsPerPage;
    const pageItems = data.slice(start, start + APP_CONFIG.itemsPerPage);
    let bhtml = '';
    pageItems.forEach((item, idx) => {
        const rowId = item.id || item.ID || item._id || item.no || item.kode || item.number || item.nik || item.uuid || 'row_' + idx;
        bhtml += `<tr data-row-id="${rowId}">`;
        headers.slice(0, 10).forEach(h => {
            let val = item[h];
            if (val === undefined || val === null) val = '';
            let cls = '';
            let display = '';
            if (typeof val === 'number') {
                display = formatNumber(val);
                cls = val < 0 ? 'cell-negative' : val > 0 ? 'cell-positive' : '';
            } else if (typeof val === 'boolean') {
                display = val ? 'Yes' : 'No';
            } else {
                display = String(val);
                const lower = String(val).toLowerCase();
                if (h.toLowerCase().includes('status')) {
                    if (lower.includes('selesai') || lower.includes('completed') || lower.includes('done')) display = `<span class="badge badge-success">${val}</span>`;
                    else if (lower.includes('pending') || lower.includes('proses')) display = `<span class="badge badge-warning">${val}</span>`;
                    else if (lower.includes('gagal') || lower.includes('failed')) display = `<span class="badge badge-danger">${val}</span>`;
                    else if (lower.includes('active') || lower.includes('aktif')) display = `<span class="badge badge-info">${val}</span>`;
                }
                if (typeof val === 'string' && val.length > 25 && !display.includes('<span')) display = val.substring(0,22) + '…';
            }
            const isCalc = calculatedColumns.some(c => c.as === h);
            const bg = isCalc ? 'style="background:var(--bg-calculated);"' : '';
            const isCat = sheet?.profile?.textColumns?.includes(h) && (sheet?.stats[h]?.unique || 0) <= 15;
            bhtml += `
                <td class="editable ${cls}" data-header="${h}" ${bg} ondblclick="startCellEdit(this, '${rowId}', '${h}', ${isCat})">
                    <span class="editable-value">${display}</span>
                    ${isCat ? 
                        `<select class="editable-select" data-header="${h}" onchange="saveCellEdit('${rowId}','${h}',this.value)" onblur="cancelCellEdit()">
                            <option value="">-- Select --</option>
                            ${getUniqueValues(h).map(v => `<option value="${v}" ${v === val ? 'selected' : ''}>${v}</option>`).join('')}
                        </select>` :
                        `<input class="editable-input" type="text" value="${typeof val === 'string' ? val.replace(/"/g,'&quot;') : val}" 
                            data-header="${h}" onkeydown="handleCellEditKey(event, '${rowId}', '${h}')" onblur="saveCellEdit('${rowId}','${h}',this.value)">`
                    }
                </td>
            `;
        });
        bhtml += `<td>
            <button class="btn-edit" onclick="editRecord('${rowId}')"><i class="fas fa-edit"></i></button>
            <button class="btn-delete" onclick="deleteItem('${rowId}')"><i class="fas fa-trash"></i></button>
        </td></tr>`;
    });
    tbody.innerHTML = bhtml;
    renderPagination(data.length);
}

function getUniqueValues(header) {
    const data = dataCache[currentSheet] || [];
    return [...new Set(data.map(i => i[header]).filter(v => v !== '' && v !== null && v !== undefined))].sort();
}

// ============================================================
// CELL EDITING
// ============================================================
function startCellEdit(td, rowId, header, isCategory) {
    if (editingCell) cancelCellEdit();
    const row = td.closest('tr');
    if (!row) return;
    editingCell = td;
    editingRowId = rowId;
    editingHeader = header;
    row.classList.add('editing');
    td.classList.add('editing');
    if (isCategory) {
        const select = td.querySelector('.editable-select');
        if (select) { select.style.display = 'block'; setTimeout(() => select.focus(), 50); }
    } else {
        const input = td.querySelector('.editable-input');
        if (input) { input.style.display = 'block'; setTimeout(() => { input.focus(); input.select(); }, 50); }
    }
    const span = td.querySelector('.editable-value');
    if (span) span.style.display = 'none';
}

function handleCellEditKey(e, rowId, header) {
    if (e.key === 'Enter') { e.preventDefault(); saveCellEdit(rowId, header, e.target.value); }
    else if (e.key === 'Escape') { e.preventDefault(); cancelCellEdit(); }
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
    const span = editingCell.querySelector('.editable-value');
    if (span) span.style.display = 'inline';
    editingCell = null; editingRowId = null; editingHeader = null;
}

async function saveCellEdit(rowId, header, newValue) {
    const data = getRowData(rowId);
    if (!data) { cancelCellEdit(); return; }
    let parsed = newValue;
    const old = data[header];
    if (typeof old === 'number') parsed = parseFloat(newValue) || 0;
    else if (typeof old === 'boolean') parsed = (newValue === 'true' || newValue === '1');
    if (parsed !== old && parsed !== '') {
        showToast('<i class="fas fa-spinner fa-spin"></i> Saving...', 'info');
        try {
            const res = await safeFetch(API_URL, {
                method: 'POST',
                body: JSON.stringify({ action: 'update', sheet: currentSheet, id: rowId, data: { [header]: parsed } })
            });
            if (res.status === 'success') {
                data[header] = parsed;
                showToast('<i class="fas fa-check"></i> Saved!', 'success');
                renderTable(currentSheet);
            } else {
                showToast('<i class="fas fa-times"></i> ' + (res.message || 'Save failed'), 'error');
            }
        } catch (e) {
            showToast('<i class="fas fa-times"></i> Error: ' + e.message, 'error');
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
// CRUD OPERATIONS
// ============================================================
function openAddModal() {
    const sheet = sheetInfo.find(s => s.name === currentSheet);
    const headers = sheet?.headers || [];
    const modal = createModal('Add Record', `
        <form id="addForm" onsubmit="event.preventDefault(); saveNewRecord();">
            <div id="addFields">${headers.filter(h => !h.toLowerCase().includes('id')).map(h => 
                `<div class="form-group"><label>${h}</label><input type="text" id="add_${h}"></div>`
            ).join('')}</div>
            <div class="form-actions">
                <button type="submit" class="btn-save"><i class="fas fa-save"></i> Save</button>
                <button type="button" class="btn-cancel" onclick="closeModal(this)">Cancel</button>
            </div>
        </form>
    `);
    modal.classList.add('show');
}

async function saveNewRecord() {
    const sheet = sheetInfo.find(s => s.name === currentSheet);
    const headers = sheet?.headers || [];
    const data = {};
    headers.forEach(h => {
        if (!h.toLowerCase().includes('id')) {
            const input = document.getElementById(`add_${h}`);
            if (input) data[h] = input.value;
        }
    });
    showToast('<i class="fas fa-spinner fa-spin"></i> Saving...', 'info');
    try {
        const res = await safeFetch(API_URL, { method: 'POST', body: JSON.stringify({ action: 'create', sheet: currentSheet, data }) });
        if (res.status === 'success') {
            showToast('<i class="fas fa-check"></i> Record added!', 'success');
            const reload = await safeFetch(`${API_URL}?action=read&sheet=${encodeURIComponent(currentSheet)}&limit=10000`);
            if (reload.status === 'success') {
                dataCache[currentSheet] = reload.data.items || [];
                filteredData = [...dataCache[currentSheet]];
                renderDashboard(currentSheet);
            }
            closeModal(document.querySelector('.modal-overlay.show'));
        } else {
            showToast('<i class="fas fa-times"></i> ' + (res.message || 'Failed'), 'error');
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
        <form id="editForm" onsubmit="event.preventDefault(); updateRecord('${rowId}');">
            <div id="editFields">${headers.filter(h => !h.toLowerCase().includes('id')).map(h => 
                `<div class="form-group"><label>${h}</label><input type="text" id="edit_${h}" value="${data[h] || ''}"></div>`
            ).join('')}</div>
            <div class="form-actions">
                <button type="submit" class="btn-save"><i class="fas fa-save"></i> Update</button>
                <button type="button" class="btn-cancel" onclick="closeModal(this)">Cancel</button>
            </div>
        </form>
    `);
    modal.classList.add('show');
}

async function updateRecord(rowId) {
    const sheet = sheetInfo.find(s => s.name === currentSheet);
    const headers = sheet?.headers || [];
    const data = {};
    headers.forEach(h => {
        if (!h.toLowerCase().includes('id')) {
            const input = document.getElementById(`edit_${h}`);
            if (input) data[h] = input.value;
        }
    });
    showToast('<i class="fas fa-spinner fa-spin"></i> Updating...', 'info');
    try {
        const res = await safeFetch(API_URL, { method: 'POST', body: JSON.stringify({ action: 'update', sheet: currentSheet, id: rowId, data }) });
        if (res.status === 'success') {
            showToast('<i class="fas fa-check"></i> Record updated!', 'success');
            const reload = await safeFetch(`${API_URL}?action=read&sheet=${encodeURIComponent(currentSheet)}&limit=10000`);
            if (reload.status === 'success') {
                dataCache[currentSheet] = reload.data.items || [];
                filteredData = [...dataCache[currentSheet]];
                renderDashboard(currentSheet);
            }
            closeModal(document.querySelector('.modal-overlay.show'));
        } else {
            showToast('<i class="fas fa-times"></i> ' + (res.message || 'Failed'), 'error');
        }
    } catch (e) {
        showToast('<i class="fas fa-times"></i> Error: ' + e.message, 'error');
    }
}

async function deleteItem(rowId) {
    if (!confirm('Delete this record?')) return;
    showToast('<i class="fas fa-spinner fa-spin"></i> Deleting...', 'info');
    try {
        const res = await safeFetch(API_URL, { method: 'POST', body: JSON.stringify({ action: 'delete', sheet: currentSheet, id: rowId }) });
        if (res.status === 'success') {
            showToast('<i class="fas fa-check"></i> Deleted!', 'success');
            const reload = await safeFetch(`${API_URL}?action=read&sheet=${encodeURIComponent(currentSheet)}&limit=10000`);
            if (reload.status === 'success') {
                dataCache[currentSheet] = reload.data.items || [];
                filteredData = [...dataCache[currentSheet]];
                renderDashboard(currentSheet);
            }
        } else {
            showToast('<i class="fas fa-times"></i> ' + (res.message || 'Failed'), 'error');
        }
    } catch (e) {
        showToast('<i class="fas fa-times"></i> Error: ' + e.message, 'error');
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
    filteredData = keyword ? data.filter(item => Object.values(item).some(v => String(v).toLowerCase().includes(keyword))) : [...data];
    currentPage = 1;
    renderTable(currentSheet);
    const rc = document.getElementById('recordCount');
    if (rc) rc.textContent = `${filteredData.length} records`;
}

function sortTable(column) {
    filteredData.sort((a, b) => {
        const va = a[column] !== undefined ? a[column] : '';
        const vb = b[column] !== undefined ? b[column] : '';
        if (typeof va === 'number' && typeof vb === 'number') return va - vb;
        return String(va).localeCompare(String(vb));
    });
    renderTable(currentSheet);
}

// ============================================================
// PAGINATION
// ============================================================
function renderPagination(total) {
    const bar = document.getElementById('paginationBar');
    if (!bar) return;
    const totalPages = Math.ceil(total / APP_CONFIG.itemsPerPage);
    if (totalPages <= 1) { bar.innerHTML = ''; return; }
    const start = (currentPage - 1) * APP_CONFIG.itemsPerPage + 1;
    const end = Math.min(currentPage * APP_CONFIG.itemsPerPage, total);
    let html = `<div class="info">${start}-${end} of ${total}</div><div class="pages">`;
    html += `<button onclick="goToPage(${currentPage - 1})" ${currentPage === 1 ? 'disabled' : ''}><i class="fas fa-angle-left"></i></button>`;
    let sp = Math.max(1, currentPage - 2);
    let ep = Math.min(totalPages, sp + 4);
    if (ep - sp < 4) sp = Math.max(1, ep - 4);
    for (let i = sp; i <= ep; i++) html += `<button onclick="goToPage(${i})" class="${i === currentPage ? 'active' : ''}">${i}</button>`;
    html += `<button onclick="goToPage(${currentPage + 1})" ${currentPage === totalPages ? 'disabled' : ''}><i class="fas fa-angle-right"></i></button></div>`;
    bar.innerHTML = html;
}

function goToPage(page) {
    const total = Math.ceil(filteredData.length / APP_CONFIG.itemsPerPage);
    if (page < 1 || page > total) return;
    currentPage = page;
    renderTable(currentSheet);
}

// ============================================================
// FORMULA MODAL
// ============================================================
function openFormulaModal() {
    const sheet = sheetInfo.find(s => s.name === currentSheet);
    const headers = sheet?.headers || [];
    const modal = createModal('Formula Builder', `
        <p style="font-size:11px;color:var(--text-muted);margin-bottom:10px;">Gunakan [Nama Kolom] untuk referensi. Contoh: [Harga] * [Qty]</p>
        <div class="form-group"><label>Nama Kolom Baru</label><input type="text" id="formulaNewName" placeholder="Total"></div>
        <div class="form-group">
            <label>Formula</label>
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:4px;">
                ${['[', ']', ' + ', ' - ', ' * ', ' / ', '(', ')', 'SUM(', 'AVG(', 'IF(', 'CONCAT('].map(op => 
                    `<button class="qa-btn" onclick="insertFormulaRef('${op}')">${op}</button>`
                ).join('')}
            </div>
            <input type="text" id="formulaInput" placeholder="[Harga] * [Qty]">
        </div>
        <div class="form-group">
            <label>Kolom Tersedia</label>
            <div id="formulaCols" style="display:flex;gap:4px;flex-wrap:wrap;padding:4px;background:var(--bg-hover);border-radius:4px;min-height:30px;">
                ${headers.map(h => `<button class="qa-btn" onclick="insertFormulaRef('[${h}]')" style="font-size:9px;padding:2px 8px;">${h}</button>`).join('')}
            </div>
        </div>
        <div class="form-group"><label>Preview</label><input type="text" id="formulaPreview" readonly style="background:var(--bg-hover);font-family:monospace;font-size:11px;"></div>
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
    if (!formula || data.length === 0) { preview.value = 'Preview will appear here'; return; }
    try {
        const result = evaluateFormulaOnRow(formula, data[0]);
        preview.value = `Hasil: ${result}`;
    } catch (e) {
        preview.value = 'Error: ' + e.message;
    }
}

async function applyFormula() {
    const name = document.getElementById('formulaNewName')?.value.trim();
    const formula = document.getElementById('formulaInput')?.value.trim();
    if (!name || !formula) { showToast('Nama dan formula wajib diisi', 'error'); return; }
    showToast('<i class="fas fa-spinner fa-spin"></i> Processing...', 'info');
    closeModal(document.querySelector('.modal-overlay.show'));
    try {
        const newData = filteredData.map(row => {
            const newRow = { ...row };
            try { newRow[name] = evaluateFormulaOnRow(formula, row); } catch (e) { newRow[name] = '#ERROR'; }
            return newRow;
        });
        calculatedColumns.push({ as: name, formula });
        filteredData = newData;
        dataCache[currentSheet] = newData;
        showToast(`<i class="fas fa-check-circle"></i> Column "${name}" created!`, 'success');
        renderDashboard(currentSheet);
    } catch (e) {
        showToast('<i class="fas fa-times-circle"></i> Error: ' + e.message, 'error');
    }
}

// ============================================================
// CHART MODAL
// ============================================================
function openChartModal() {
    const sheet = sheetInfo.find(s => s.name === currentSheet);
    const headers = sheet?.headers || [];
    const textCols = sheet?.profile?.textColumns || [];
    const numCols = sheet?.profile?.numericColumns || [];
    const modal = createModal('Custom Chart', `
        <div class="form-row">
            <div class="form-group"><label>Tipe Chart</label><select id="chartType">
                ${['bar','line','pie','doughnut','scatter','radar','polarArea'].map(t => `<option value="${t}">${t}</option>`).join('')}
            </select></div>
            <div class="form-group"><label>Agregasi</label><select id="chartAggregation">
                ${['sum','avg','count','min','max','median'].map(a => `<option value="${a}">${a.toUpperCase()}</option>`).join('')}
            </select></div>
        </div>
        <div class="form-group"><label>Kategori</label><select id="chartCategory">${textCols.map(c => `<option value="${c}">${c}</option>`).join('')}</select></div>
        <div class="form-group"><label>Nilai</label><select id="chartValue">${numCols.map(c => `<option value="${c}">${c}</option>`).join('')}</select></div>
        <div class="form-group"><label>Judul</label><input type="text" id="chartTitle" placeholder="Judul chart..."></div>
        <div class="form-actions"><button class="btn-save" onclick="createCustomChart()"><i class="fas fa-chart-bar"></i> Create</button><button class="btn-cancel" onclick="closeModal(this)">Cancel</button></div>
    `);
    modal.classList.add('show');
}

function createCustomChart() {
    const type = document.getElementById('chartType').value;
    const agg = document.getElementById('chartAggregation').value;
    const cat = document.getElementById('chartCategory').value;
    const val = document.getElementById('chartValue').value;
    const title = document.getElementById('chartTitle').value || `${agg} ${val} per ${cat}`;
    if (!cat || !val) { showToast('Pilih kolom kategori dan nilai', 'error'); return; }
    const data = filteredData.length > 0 ? filteredData : (dataCache[currentSheet] || []);
    const groups = {};
    data.forEach(d => {
        const key = d[cat] || 'Unknown';
        const v = parseFloat(d[val]) || 0;
        if (!groups[key]) groups[key] = { sum: 0, count: 0, min: Infinity, max: -Infinity, values: [] };
        groups[key].sum += v;
        groups[key].count += 1;
        groups[key].min = Math.min(groups[key].min, v);
        groups[key].max = Math.max(groups[key].max, v);
        groups[key].values.push(v);
    });
    let chartData = Object.entries(groups).map(([k, g]) => {
        let value = 0;
        if (agg === 'sum') value = g.sum;
        else if (agg === 'avg') value = g.sum / g.count;
        else if (agg === 'count') value = g.count;
        else if (agg === 'min') value = g.min;
        else if (agg === 'max') value = g.max;
        else if (agg === 'median') {
            const sorted = [...g.values].sort((a,b) => a-b);
            value = sorted.length > 0 ? sorted[Math.floor(sorted.length/2)] : 0;
        }
        return { label: k, value };
    }).sort((a,b) => b.value - a.value).slice(0, 10);
    customCharts.push({ type, title, data, cat, val });
    renderCustomCharts();
    closeModal(document.querySelector('.modal-overlay.show'));
    showToast(`<i class="fas fa-check-circle"></i> Chart created!`, 'success');
}

function renderCustomCharts() {
    document.querySelectorAll('.custom-chart-card').forEach(el => el.remove());
    const grid = document.getElementById('chartsGrid');
    if (!grid) return;
    customCharts.forEach((chart, idx) => {
        const card = document.createElement('div');
        card.className = 'chart-card custom-chart-card';
        card.innerHTML = `
            <div class="chart-header">
                <h4>${chart.title}</h4>
                <button onclick="removeCustomChart(${idx})" style="background:var(--red);color:#fff;border:none;border-radius:4px;padding:1px 6px;cursor:pointer;font-size:8px;"><i class="fas fa-times"></i></button>
            </div>
            <div class="chart-wrapper"><canvas id="customChart${idx}"></canvas></div>
        `;
        grid.appendChild(card);
        const ctx = document.getElementById(`customChart${idx}`).getContext('2d');
        const colors = getChartColors();
        const isPie = chart.type === 'pie' || chart.type === 'doughnut' || chart.type === 'polarArea';
        if (chartInstances[`customChart${idx}`]) chartInstances[`customChart${idx}`].destroy();
        chartInstances[`customChart${idx}`] = new Chart(ctx, {
            type: chart.type,
            data: {
                labels: chart.data.map(d => d.label.length > 12 ? d.label.substring(0,10) + '…' : d.label),
                datasets: [{
                    label: chart.title,
                    data: chart.data.map(d => d.value),
                    backgroundColor: isPie ? COLORS.slice(0, chart.data.length) : 'rgba(59, 130, 246, 0.7)',
                    borderColor: isPie ? COLORS.slice(0, chart.data.length) : '#3b82f6',
                    borderWidth: 2,
                    tension: chart.type === 'line' ? 0.3 : undefined,
                    fill: chart.type === 'line'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: isPie ? 'right' : 'top',
                        labels: { color: colors.text, font: { size: 8 }, boxWidth: 10, padding: 6 }
                    }
                },
                scales: isPie ? {} : {
                    x: { ticks: { color: colors.text, font: { size: 7 }, maxRotation: 30 }, grid: { color: colors.grid } },
                    y: { ticks: { color: colors.text, font: { size: 7 } }, grid: { color: colors.grid }, beginAtZero: true }
                }
            }
        });
    });
}

function removeCustomChart(idx) {
    customCharts.splice(idx, 1);
    renderCustomCharts();
    showToast('Chart removed', 'success');
}

// ============================================================
// RENDER CHARTS (Auto)
// ============================================================
function renderCharts(sheetName) {
    const data = filteredData;
    const sheet = sheetInfo.find(s => s.name === sheetName);
    const stats = sheet?.stats || {};
    const colors = getChartColors();
    
    // Main Chart - Distribution
    let bestCat = null, bestCount = 0;
    for (const [h, s] of Object.entries(stats)) {
        if (s.type === 'text' && s.unique > 1 && s.unique <= 15 && s.unique > bestCount) {
            bestCount = s.unique; bestCat = h;
        }
    }
    const mc = document.getElementById('mainChart');
    if (mc) {
        const ctx = mc.getContext('2d');
        if (chartInstances.mainChart) chartInstances.mainChart.destroy();
        if (bestCat && stats[bestCat]?.distribution) {
            const dist = stats[bestCat].distribution;
            const entries = Object.entries(dist).sort((a,b) => b[1] - a[1]).slice(0, 8);
            document.getElementById('mainChartBadge').textContent = bestCat;
            chartInstances.mainChart = new Chart(ctx, {
                type: 'doughnut',
                data: { labels: entries.map(e => e[0].length > 12 ? e[0].substring(0,10)+'…' : e[0]), datasets: [{ data: entries.map(e => e[1]), backgroundColor: COLORS.slice(0, entries.length), borderWidth: 2, borderColor: colors.bg }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'right', labels: { color: colors.text, font: { size: 8 }, usePointStyle: true, boxWidth: 10, padding: 4 } } } }
            });
        } else {
            document.getElementById('mainChartBadge').textContent = 'No Categories';
            chartInstances.mainChart = new Chart(ctx, { type: 'doughnut', data: { labels: ['No Data'], datasets: [{ data: [1], backgroundColor: ['#94a3b8'] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
        }
    }
    
    // Trend Chart
    const tc = document.getElementById('trendChart');
    if (tc) {
        const ctx = tc.getContext('2d');
        if (chartInstances.trendChart) chartInstances.trendChart.destroy();
        const numCols = Object.keys(stats).filter(h => stats[h].type === 'numeric' && stats[h].count > 2);
        if (numCols.length >= 2 && data.length > 5) {
            const c1 = numCols[0], c2 = numCols[1];
            document.getElementById('trendChartBadge').textContent = `${c1} vs ${c2}`;
            const sorted = [...data].sort((a,b) => (parseFloat(a[c1])||0) - (parseFloat(b[c1])||0)).slice(0, 30);
            chartInstances.trendChart = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: sorted.map((_,i) => i+1),
                    datasets: [
                        { label: c1, data: sorted.map(d => parseFloat(d[c1])||0), backgroundColor: 'rgba(59,130,246,0.6)', borderRadius: 3 },
                        { label: c2, data: sorted.map(d => parseFloat(d[c2])||0), type: 'line', borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.1)', borderWidth: 2, pointRadius: 3, tension: 0.3, fill: true }
                    ]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: { legend: { labels: { color: colors.text, font: { size: 8 }, boxWidth: 10, padding: 4 } } },
                    scales: { x: { ticks: { display: false }, grid: { color: colors.grid } }, y: { ticks: { color: colors.text, font: { size: 7 } }, grid: { color: colors.grid } } }
                }
            });
        } else {
            document.getElementById('trendChartBadge').textContent = 'No Relations';
            chartInstances.trendChart = new Chart(ctx, { type: 'bar', data: { labels: ['No Data'], datasets: [{ data: [0], backgroundColor: ['#94a3b8'] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
        }
    }
    
    // Category Chart
    const cc = document.getElementById('categoryChart');
    if (cc) {
        const ctx = cc.getContext('2d');
        if (chartInstances.categoryChart) chartInstances.categoryChart.destroy();
        let secondCat = null;
        for (const [h, s] of Object.entries(stats)) {
            if (s.type === 'text' && s.unique > 1 && s.unique <= 15 && h !== bestCat) { secondCat = h; break; }
        }
        if (secondCat && stats[secondCat]?.distribution) {
            const dist = stats[secondCat].distribution;
            const entries = Object.entries(dist).sort((a,b) => b[1] - a[1]).slice(0, 8);
            document.getElementById('categoryChartBadge').textContent = secondCat;
            chartInstances.categoryChart = new Chart(ctx, {
                type: 'bar',
                data: { labels: entries.map(e => e[0].length > 12 ? e[0].substring(0,10)+'…' : e[0]), datasets: [{ label: 'Count', data: entries.map(e => e[1]), backgroundColor: COLORS.slice(0, entries.length), borderRadius: 4 }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: colors.text, font: { size: 7 }, maxRotation: 30 }, grid: { color: colors.grid } }, y: { ticks: { color: colors.text, font: { size: 7 } }, grid: { color: colors.grid }, beginAtZero: true } } }
            });
        } else {
            document.getElementById('categoryChartBadge').textContent = 'No Categories';
            chartInstances.categoryChart = new Chart(ctx, { type: 'bar', data: { labels: ['No Data'], datasets: [{ data: [0], backgroundColor: ['#94a3b8'] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
        }
    }
    renderCustomCharts();
}

// ============================================================
// DATA REPORT TAB
// ============================================================
function renderDataReport() {
    const container = document.getElementById('data-content');
    if (!container) return;
    let html = `<div class="data-report-grid">`;
    sheetInfo.forEach(sheet => {
        const data = dataCache[sheet.name] || [];
        const stats = sheet.stats || {};
        const numCols = Object.keys(stats).filter(k => stats[k].type === 'numeric');
        const total = numCols.reduce((s, col) => s + (stats[col]?.sum || 0), 0);
        html += `
            <div class="data-report-card" onclick="switchSheet('${sheet.name}')">
                <div class="report-title"><i class="fas fa-table"></i> ${sheet.name}</div>
                <div class="report-value">${data.length}</div>
                <div class="report-desc">${numCols.length} numeric | Total: ${formatNumber(total)}</div>
                <div class="report-desc" style="color:var(--text-muted);">Quality: ${sheet.qualityScore || 75}/100</div>
            </div>
        `;
    });
    html += `</div>
        <div class="table-section">
            <div class="table-toolbar">
                <div class="search-group"><input type="text" id="dataSearch" placeholder="Search all..." onkeyup="searchAllData()"></div>
                <span style="font-size:9px;color:var(--text-muted);">Total: ${Object.values(dataCache).reduce((s,a) => s + (a?.length||0), 0)} records</span>
            </div>
            <div class="table-wrap" style="max-height:400px;">
                <table><thead id="dataReportHeader"></thead><tbody id="dataReportBody"></tbody></table>
            </div>
        </div>
    `;
    container.innerHTML = html;
    renderAllDataTable();
}

function renderAllDataTable() {
    const allData = [];
    Object.keys(dataCache).forEach(name => {
        (dataCache[name] || []).forEach(item => allData.push({ ...item, _sheet: name }));
    });
    const header = document.getElementById('dataReportHeader');
    const body = document.getElementById('dataReportBody');
    if (!header || !body) return;
    if (allData.length === 0) { body.innerHTML = '<tr><td style="text-align:center;padding:20px;">No data</td></tr>'; return; }
    const headers = Object.keys(allData[0]).filter(h => h !== '_sheet').slice(0, 8);
    header.innerHTML = `<tr><th>Sheet</th>${headers.map(h => `<th>${h}</th>`).join('')}</tr>`;
    body.innerHTML = allData.slice(0, 50).map(row => `
        <tr><td><span class="badge badge-info">${row._sheet}</span></td>${headers.map(h => `<td>${truncateText(row[h] || '', 20)}</td>`).join('')}</tr>
    `).join('');
}

function searchAllData() {
    const keyword = document.getElementById('dataSearch')?.value?.toLowerCase() || '';
    document.querySelectorAll('#dataReportBody tr').forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(keyword) ? '' : 'none';
    });
}

// ============================================================
// FORMS TAB
// ============================================================
function renderFormsList() {
    const container = document.getElementById('forms-content');
    if (!container) return;
    let html = `
        <div class="quick-actions"><button class="qa-btn primary" onclick="openFormBuilder()"><i class="fas fa-plus"></i> New Form</button></div>
        <div class="forms-grid">
    `;
    if (savedForms.length === 0) {
        html += `<div style="text-align:center;padding:30px;color:var(--text-muted);grid-column:1/-1;">No forms saved yet.</div>`;
    } else {
        savedForms.forEach((form, idx) => {
            const fields = form.fields.split('\n').filter(l => l.trim());
            html += `
                <div class="form-card" onclick="openForm('${form.id}')">
                    <div class="form-name"><i class="fas fa-file-alt"></i> ${form.name}</div>
                    <div class="form-meta">${fields.length} fields | ${formatDate(form.createdAt)}</div>
                    <div class="form-actions">
                        <button class="btn-edit" onclick="event.stopPropagation();editForm(${idx})"><i class="fas fa-edit"></i></button>
                        <button class="btn-delete" onclick="event.stopPropagation();deleteForm(${idx})"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            `;
        });
    }
    html += '</div>';
    container.innerHTML = html;
}

function openFormBuilder() {
    const modal = createModal('Form Builder', `
        <div class="form-row">
            <div class="form-group"><label>Nama Form</label><input type="text" id="formName" placeholder="Invoice, Surat Jalan..."></div>
            <div class="form-group"><label>Template</label><select id="formTemplate" onchange="loadFormTemplate()">
                <option value="">-- Custom --</option>
                <option value="invoice">Invoice</option>
                <option value="suratjalan">Surat Jalan</option>
                <option value="po">Purchase Order</option>
                <option value="bidding">Bidding</option>
                <option value="contract">Kontrak</option>
            </select></div>
        </div>
        <div class="form-group"><label>Fields</label><textarea id="formFields" rows="6" placeholder="Nama: text&#10;Tanggal: date&#10;Jumlah: number">Nama: text
Tanggal: date
Jumlah: number
Status: select:Active,Inactive</textarea></div>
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
    const template = document.getElementById('formTemplate').value;
    const templates = {
        invoice: 'Nomor Invoice: text\nTanggal Invoice: date\nKlien: text\nAlamat: text\nDeskripsi: text\nJumlah: number\nPajak: number\nTotal: number\nStatus: select:Draft,Confirmed,Paid',
        suratjalan: 'Nomor SJ: text\nTanggal: date\nPenerima: text\nAlamat: text\nDeskripsi: text\nJumlah: number\nDikirim: text\nStatus: select:Draft,Sent,Received',
        po: 'Nomor PO: text\nTanggal: date\nVendor: text\nAlamat: text\nDeskripsi: text\nJumlah: number\nHarga: number\nTotal: number\nStatus: select:Draft,Approved,Closed',
        bidding: 'Nomor Bidding: text\nTanggal: date\nProyek: text\nKlien: text\nNilai: number\nStatus: select:Draft,Submitted,Won,Lost',
        contract: 'Nomor Kontrak: text\nTanggal Mulai: date\nTanggal Selesai: date\nPihak 1: text\nPihak 2: text\nNilai: number\nStatus: select:Draft,Active,Completed,Terminated'
    };
    const fields = document.getElementById('formFields');
    const name = document.getElementById('formName');
    if (template && templates[template]) {
        fields.value = templates[template];
        name.value = template.charAt(0).toUpperCase() + template.slice(1);
    }
}

function generateFormPreview() {
    const fields = document.getElementById('formFields')?.value?.split('\n').filter(l => l.trim()) || [];
    const preview = document.getElementById('formPreview');
    if (!preview) return;
    let html = '<div style="padding:12px;background:var(--bg-secondary);border-radius:8px;border:1px solid var(--border-color);"><h4 style="margin-bottom:10px;">Form Preview</h4>';
    fields.forEach(line => {
        const parts = line.split(':');
        const label = parts[0].trim();
        const type = parts[1]?.trim() || 'text';
        const options = type.includes(':') ? type.split(':')[1] : '';
        const actualType = type.includes(':') ? type.split(':')[0] : type;
        html += `<div class="form-group"><label>${label}</label>`;
        if (actualType === 'select') {
            html += `<select><option value="">-- Select --</option>${options.split(',').map(o => `<option value="${o.trim()}">${o.trim()}</option>`).join('')}</select>`;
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
    html += `<div style="margin-top:10px;display:flex;gap:6px;"><button class="btn-save">Submit</button><button class="btn-cancel">Cancel</button></div></div>`;
    preview.innerHTML = html;
    preview.style.display = 'block';
}

function saveFormBuilder() {
    const name = document.getElementById('formName')?.value.trim();
    const fields = document.getElementById('formFields')?.value;
    if (!name) { showToast('Nama form wajib diisi', 'error'); return; }
    if (!fields?.trim()) { showToast('Fields wajib diisi', 'error'); return; }
    const form = { id: Date.now(), name, fields, createdAt: new Date().toISOString() };
    savedForms.push(form);
    localStorage.setItem('savedForms', JSON.stringify(savedForms));
    renderFormsList();
    closeModal(document.querySelector('.modal-overlay.show'));
    showToast(`<i class="fas fa-check-circle"></i> Form "${name}" saved!`, 'success');
}

function deleteForm(idx) {
    if (!confirm('Delete this form?')) return;
    savedForms.splice(idx, 1);
    localStorage.setItem('savedForms', JSON.stringify(savedForms));
    renderFormsList();
    showToast('Form deleted', 'success');
}

function editForm(idx) {
    const form = savedForms[idx];
    if (!form) return;
    openFormBuilder();
    document.getElementById('formName').value = form.name;
    document.getElementById('formFields').value = form.fields;
    savedForms.splice(idx, 1);
    localStorage.setItem('savedForms', JSON.stringify(savedForms));
    renderFormsList();
}

function openForm(formId) {
    const form = savedForms.find(f => f.id === formId);
    if (!form) return;
    const fields = form.fields.split('\n').filter(l => l.trim());
    let html = `<h3 style="margin-bottom:10px;">${form.name}</h3>`;
    fields.forEach(line => {
        const parts = line.split(':');
        const label = parts[0].trim();
        const type = parts[1]?.trim() || 'text';
        const options = type.includes(':') ? type.split(':')[1] : '';
        const actualType = type.includes(':') ? type.split(':')[0] : type;
        html += `<div class="form-group"><label>${label}</label>`;
        if (actualType === 'select') {
            html += `<select><option value="">-- Select --</option>${options.split(',').map(o => `<option value="${o.trim()}">${o.trim()}</option>`).join('')}</select>`;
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
    html += `<div style="margin-top:10px;display:flex;gap:6px;"><button class="btn-save" onclick="showToast('Submitted!','success');closeModal(this)">Submit</button><button class="btn-cancel" onclick="closeModal(this)">Close</button></div>`;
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
    if (!sheet) { container.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text-muted);">Select a sheet first</div>'; return; }
    const stats = sheet.stats || {};
    const numCols = Object.keys(stats).filter(k => stats[k].type === 'numeric');
    const textCols = Object.keys(stats).filter(k => stats[k].type === 'text');
    const profile = sheet.profile || {};
    container.innerHTML = `
        <div class="summary-grid">
            <div class="summary-card"><div class="summary-title">Records</div><div class="summary-value">${filteredData.length}</div></div>
            <div class="summary-card"><div class="summary-title">Numeric</div><div class="summary-value">${numCols.length}</div></div>
            <div class="summary-card"><div class="summary-title">Text</div><div class="summary-value">${textCols.length}</div></div>
            <div class="summary-card"><div class="summary-title">Quality</div><div class="summary-value">${sheet.qualityScore || 75}/100</div></div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;">
            <div class="chart-card"><div class="chart-header"><h4>Performance Metrics</h4></div><div class="chart-wrapper" style="height:200px;"><canvas id="analyticsChart1"></canvas></div></div>
            <div class="chart-card"><div class="chart-header"><h4>Data Quality</h4></div><div class="chart-wrapper" style="height:200px;"><canvas id="analyticsChart2"></canvas></div></div>
        </div>
    `;
    const colors = getChartColors();
    const ctx1 = document.getElementById('analyticsChart1');
    if (ctx1) {
        if (chartInstances.analytics1) chartInstances.analytics1.destroy();
        const top = numCols.slice(0, 5);
        chartInstances.analytics1 = new Chart(ctx1.getContext('2d'), {
            type: 'radar',
            data: {
                labels: top,
                datasets: [
                    { label: 'Avg', data: top.map(c => stats[c]?.average || 0), backgroundColor: 'rgba(59,130,246,0.2)', borderColor: '#3b82f6', pointBackgroundColor: '#3b82f6', pointRadius: 4 },
                    { label: 'Max', data: top.map(c => stats[c]?.max || 0), backgroundColor: 'rgba(245,158,11,0.2)', borderColor: '#f59e0b', pointBackgroundColor: '#f59e0b', pointRadius: 4 }
                ]
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: colors.text, font: { size: 9 } } } }, scales: { r: { grid: { color: colors.grid }, pointLabels: { color: colors.text, font: { size: 8 } }, ticks: { color: colors.text, display: false } } } }
        });
    }
    const ctx2 = document.getElementById('analyticsChart2');
    if (ctx2) {
        if (chartInstances.analytics2) chartInstances.analytics2.destroy();
        const comp = Object.entries(profile.completeness || {}).slice(0, 8);
        chartInstances.analytics2 = new Chart(ctx2.getContext('2d'), {
            type: 'bar',
            data: {
                labels: comp.map(([k]) => k.length > 10 ? k.substring(0,8)+'…' : k),
                datasets: [{
                    label: 'Completeness %',
                    data: comp.map(([,v]) => v * 100),
                    backgroundColor: comp.map(([,v]) => v > 0.8 ? 'rgba(34,197,94,0.7)' : v > 0.5 ? 'rgba(245,158,11,0.7)' : 'rgba(239,68,68,0.7)'),
                    borderRadius: 4
                }]
            },
            options: {
                responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
                scales: { x: { ticks: { color: colors.text, font: { size: 7 }, maxRotation: 30 }, grid: { color: colors.grid } }, y: { ticks: { color: colors.text, font: { size: 7 }, callback: v => v+'%' }, grid: { color: colors.grid }, beginAtZero: true, max: 100 } }
            }
        });
    }
}

// ============================================================
// SETTINGS TAB
// ============================================================
function renderSettings() {
    const container = document.getElementById('settings-content');
    if (!container) return;
    container.innerHTML = `
        <div class="settings-grid">
            <div class="settings-card">
                <div class="settings-title"><i class="fas fa-palette"></i> Appearance</div>
                <div class="settings-item"><span class="settings-label">Dark Mode</span><label class="toggle"><input type="checkbox" ${localStorage.getItem('darkMode') === 'true' ? 'checked' : ''} onchange="toggleTheme()"><span class="slider"></span></label></div>
                <div class="settings-item"><span class="settings-label">Language</span><select class="settings-input" onchange="saveSetting('language', this.value)"><option value="id">Indonesia</option><option value="en">English</option></select></div>
            </div>
            <div class="settings-card">
                <div class="settings-title"><i class="fas fa-database"></i> Data</div>
                <div class="settings-item"><span class="settings-label">Items Per Page</span><input class="settings-input" type="number" value="${APP_CONFIG.itemsPerPage}" onchange="saveSetting('itemsPerPage', this.value)"></div>
                <div class="settings-item"><span class="settings-label">Total Records</span><span class="settings-value">${Object.values(dataCache).reduce((s,a) => s + (a?.length||0), 0)}</span></div>
                <div class="settings-item"><span class="settings-label">Sheets</span><span class="settings-value">${sheetInfo.length}</span></div>
            </div>
            <div class="settings-card">
                <div class="settings-title"><i class="fas fa-info-circle"></i> About</div>
                <div class="settings-item"><span class="settings-label">Version</span><span class="settings-value">${APP_CONFIG.version}</span></div>
                <div class="settings-item"><span class="settings-label">Build</span><span class="settings-value">${new Date().toISOString().split('T')[0]}</span></div>
                <div class="settings-item"><span class="settings-label">Status</span><span class="settings-value" style="color:var(--green);"><i class="fas fa-circle" style="font-size:8px;"></i> Online</span></div>
            </div>
        </div>
    `;
}

function saveSetting(key, value) {
    APP_CONFIG[key] = value;
    localStorage.setItem(key, value);
    if (key === 'itemsPerPage') {
        APP_CONFIG.itemsPerPage = parseInt(value) || 15;
        renderTable(currentSheet);
    }
    showToast(`<i class="fas fa-check"></i> Setting saved!`, 'success');
}

// ============================================================
// EXPORT FUNCTIONS
// ============================================================
function openExportModal() {
    const modal = createModal('Export Data', `
        <p style="margin-bottom:8px;">Export <strong>${currentSheet}</strong></p>
        <div class="export-options">
            <div class="export-option" onclick="exportPDFReport();closeModal(this)"><span class="export-icon"><i class="fas fa-file-pdf"></i></span><div class="export-label">PDF</div><div class="export-desc">Report</div></div>
            <div class="export-option" onclick="exportFilteredData();closeModal(this)"><span class="export-icon"><i class="fas fa-file-excel"></i></span><div class="export-label">CSV</div><div class="export-desc">Data</div></div>
            <div class="export-option" onclick="exportImage();closeModal(this)"><span class="export-icon"><i class="fas fa-image"></i></span><div class="export-label">Image</div><div class="export-desc">PNG</div></div>
            <div class="export-option" onclick="exportDataJSON();closeModal(this)"><span class="export-icon"><i class="fas fa-code"></i></span><div class="export-label">JSON</div><div class="export-desc">Data</div></div>
        </div>
        <div class="form-actions"><button class="btn-cancel" onclick="closeModal(this)">Close</button></div>
    `);
    modal.classList.add('show');
}

async function exportPDFReport() {
    showToast('Generating PDF...', 'info');
    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('p', 'mm', 'a4');
        const w = doc.internal.pageSize.getWidth();
        let y = 15;
        doc.setFontSize(20); doc.setFont(undefined, 'bold'); doc.setTextColor(59,130,246);
        doc.text('Data Report', w/2, y, { align: 'center' }); y += 10;
        doc.setFontSize(11); doc.setTextColor(51,65,85);
        doc.text(`Sheet: ${currentSheet}`, w/2, y, { align: 'center' }); y += 6;
        doc.text(`Generated: ${new Date().toLocaleString('id-ID')}`, w/2, y, { align: 'center' }); y += 8;
        doc.setFontSize(10); doc.setFont(undefined, 'bold');
        doc.text(`Total Records: ${filteredData.length}`, 14, y); y += 6;
        doc.text(`Columns: ${Object.keys(filteredData[0] || {}).length}`, 14, y); y += 8;
        const headers = Object.keys(filteredData[0] || {}).slice(0, 8);
        const body = filteredData.slice(0, 15).map(r => headers.map(h => String(r[h] || '').substring(0, 20)));
        doc.autoTable({ head: [headers], body, startY: y, styles: { fontSize: 7, cellPadding: 2 }, headStyles: { fillColor: [59,130,246], fontSize: 7 } });
        doc.save(`${currentSheet}_Report.pdf`);
        showToast('PDF exported!', 'success');
    } catch (e) {
        showToast('PDF failed: ' + e.message, 'error');
    }
}

function exportFilteredData() {
    try {
        if (!filteredData.length) { showToast('No data to export', 'error'); return; }
        const headers = Object.keys(filteredData[0]);
        const rows = [headers.join(',')];
        filteredData.forEach(r => {
            rows.push(headers.map(h => {
                const v = r[h] ?? '';
                const s = String(v).replace(/"/g, '""');
                return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s}"` : s;
            }).join(','));
        });
        const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
        const link = document.createElement('a');
        link.download = `${currentSheet}_data.csv`;
        link.href = URL.createObjectURL(blob);
        link.click();
        showToast(`${filteredData.length} records exported!`, 'success');
    } catch (e) {
        showToast('CSV failed: ' + e.message, 'error');
    }
}

async function exportImage() {
    showToast('Capturing...', 'info');
    try {
        const canvas = await html2canvas(document.getElementById('appBody'), { scale: 2, backgroundColor: document.getElementById('appContainer').classList.contains('dark') ? '#0f172a' : '#f1f5f9', useCORS: true, logging: false });
        const link = document.createElement('a');
        link.download = `${currentSheet}_dashboard.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        showToast('Image exported!', 'success');
    } catch (e) {
        showToast('Image failed: ' + e.message, 'error');
    }
}

function exportDataJSON() {
    try {
        const blob = new Blob([JSON.stringify(filteredData, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        link.download = `${currentSheet}_data.json`;
        link.href = URL.createObjectURL(blob);
        link.click();
        showToast('JSON exported!', 'success');
    } catch (e) {
        showToast('JSON failed: ' + e.message, 'error');
    }
}

// ============================================================
// REFRESH DATA
// ============================================================
function refreshData() {
    if (isLoading) return;
    document.getElementById('loadingScreen').classList.remove('hidden');
    loadAllData();
}

// ============================================================
// INIT
// ============================================================
loadTheme();
document.addEventListener('DOMContentLoaded', function() {
    // Load settings
    const dark = localStorage.getItem('darkMode') === 'true';
    if (dark) {
        document.getElementById('appContainer').classList.add('dark');
        const btn = document.querySelector('#themeBtn i');
        if (btn) btn.className = 'fas fa-sun';
    }
});

// ============================================================
// EXPOSE TO GLOBAL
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
window.renderSettings = renderSettings;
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
window.exportPDFReport = exportPDFReport;
window.exportFilteredData = exportFilteredData;
window.exportImage = exportImage;
window.exportDataJSON = exportDataJSON;
window.createModal = createModal;
window.closeModal = closeModal;
window.formatNumber = formatNumber;
window.formatCurrency = formatCurrency;
window.formatDate = formatDate;
window.truncateText = truncateText;
window.showToast = showToast;
window.updateLoading = updateLoading;
window.sleep = sleep;
window.safeFetch = safeFetch;
window.evaluateFormulaOnRow = evaluateFormulaOnRow;
window.saveSetting = saveSetting;
