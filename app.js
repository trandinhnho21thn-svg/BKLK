// --- Register Plugins ---
Chart.register(ChartDataLabels);

// --- Defaults ---
Chart.defaults.color = '#e2e8f0';
Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.1)';
Chart.defaults.font.family = "'Inter', sans-serif";

let rawData = [];
let filteredData = [];
let currentView = 'landing';
let chartInstances = {};
let currentDetailData = [];
let uploadHistory = [];
let userRole = 'guest';
let viewHistory = [];

const ADMIN_PASSWORD = '1357924680';
const COLUMNS = [
    "Ngày", "Số", "Ngày đặt ứng", "Tên trạm", "Mã hàng", "Tên hàng hoá", 
    "Số lượng đặt", "Mục đích xuất", "Mã", "Tên", "Số Serial", 
    "Đặt ứng", "Đã duyệt", "Đã xuất", "Số phiếu xuất", "Ngày xuất", 
    "Mã hàng xuất", "Tên hàng hoá xuất", "Số lượng xuất"
];

// --- Khởi tạo ---
document.addEventListener('DOMContentLoaded', async () => {
    initEventListeners();
    await loadInitialData();
});

async function loadInitialData() {
    try {
        const saved = await localforage.getItem('componentData');
        const history = await localforage.getItem('uploadHistory');
        const settings = await localforage.getItem('appSettings');
        
        if (history) uploadHistory = history;
        if (settings) applySettings(settings);
        
        if (saved && saved.length > 0) {
            rawData = saved.map(d => ({ ...d, 'Ngày': new Date(d['Ngày']) }));
            filteredData = [...rawData];
            updatePurposeDropdown();
            showView('dashboard');
            renderDashboard();
        } else {
            showView('landing');
        }
    } catch (e) { showView('landing'); }
}

function initEventListeners() {
    // Navigation
    const navs = {
        'nav-home': () => showView(rawData.length ? 'dashboard' : 'landing'),
        'nav-kpi': () => { showView('kpi'); renderKPIAnalysis(); },
        'nav-purpose': () => { showView('purpose'); renderPurposeAnalysis(); },
        'nav-history': () => { showView('history'); renderHistory(); },
        'nav-settings': () => showView('settings')
    };

    Object.keys(navs).forEach(id => {
        document.getElementById(id)?.addEventListener('click', (e) => {
            e.preventDefault();
            if (id !== 'nav-home' && !rawData.length) return alert("Vui lòng tải dữ liệu trước!");
            navs[id]();
        });
    });

    document.getElementById('btn-home')?.addEventListener('click', () => showView(rawData.length ? 'dashboard' : 'landing'));
    document.getElementById('btn-back')?.addEventListener('click', () => {
        if (viewHistory.length > 1) {
            viewHistory.pop(); // Current
            const last = viewHistory.pop();
            showView(last, false);
        }
    });

    // Admin
    document.getElementById('admin-login-btn')?.addEventListener('click', () => document.getElementById('admin-modal').style.display = 'flex');
    document.getElementById('admin-close')?.addEventListener('click', () => document.getElementById('admin-modal').style.display = 'none');
    document.getElementById('admin-login-submit')?.addEventListener('click', () => {
        if (document.getElementById('admin-password').value === ADMIN_PASSWORD) {
            userRole = 'admin';
            document.body.classList.add('is-admin');
            document.getElementById('admin-modal').style.display = 'none';
            document.getElementById('admin-password').value = "";
            alert("Đã đăng nhập Admin!");
        } else alert("Sai mật khẩu!");
    });
    document.getElementById('admin-logout-btn')?.addEventListener('click', () => {
        userRole = 'guest';
        document.body.classList.remove('is-admin');
        showView('dashboard');
    });

    // File Upload
    const fileInput = document.getElementById('file-upload');
    const dropZone = document.getElementById('drop-zone');
    
    fileInput?.addEventListener('change', (e) => { if (e.target.files[0]) processFile(e.target.files[0]); });

    if (dropZone) {
        dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.style.borderColor = 'var(--primary)'; });
        dropZone.addEventListener('dragleave', () => dropZone.style.borderColor = 'var(--border)');
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.style.borderColor = 'var(--border)';
            if (e.dataTransfer.files[0]) processFile(e.dataTransfer.files[0]);
        });
    }

    // Filter
    document.getElementById('apply-filters')?.addEventListener('click', applyFilters);
    document.getElementById('filter-purpose')?.addEventListener('change', applyFilters);
    document.getElementById('search-input')?.addEventListener('input', applyFilters); // Fast search
    document.getElementById('clear-filters')?.addEventListener('click', () => {
        document.getElementById('search-input').value = "";
        document.getElementById('filter-purpose').value = "";
        document.getElementById('filter-start-date').value = "";
        document.getElementById('filter-end-date').value = "";
        filteredData = [...rawData];
        
        if (currentView === 'dashboard') renderDashboard();
        else if (currentView === 'kpi') renderKPIAnalysis();
        else if (currentView === 'purpose') renderPurposeAnalysis();
    });

    // Modal
    document.getElementById('details-close')?.addEventListener('click', () => document.getElementById('details-modal').style.display = 'none');
    document.getElementById('modal-export-excel')?.addEventListener('click', () => exportToExcel(currentDetailData));
    document.getElementById('modal-export-pdf')?.addEventListener('click', () => exportToPdf(currentDetailData));
    document.getElementById('export-all-excel')?.addEventListener('click', () => exportToExcel(filteredData));
    
    // Reset
    document.getElementById('reset-btn')?.addEventListener('click', async () => {
        if (userRole !== 'admin') return alert("Chỉ Admin mới có quyền!");
        if (confirm("Xóa toàn bộ dữ liệu?")) { await localforage.clear(); location.reload(); }
    });

    // Settings
    document.getElementById('save-settings')?.addEventListener('click', async () => {
        const s = { font: document.getElementById('setting-font').value, fontSize: document.getElementById('setting-font-size').value + 'px', bg: document.getElementById('setting-bg-color').value };
        await localforage.setItem('appSettings', s);
        applySettings(s);
        alert("Đã lưu cài đặt!");
    });

    // Summary Cards Interaction
    const cards = [
        {id: 'stat-total-card', title: 'Danh sách: Tổng số ca', filter: () => filteredData},
        {id: 'stat-shipped-card', title: 'Danh sách: Đã xuất linh kiện', filter: () => filteredData.filter(d => d._isShipped)},
        {id: 'stat-pending-card', title: 'Danh sách: Chưa xuất linh kiện', filter: () => filteredData.filter(d => !d._isShipped)},
        {id: 'stat-kpi-card', title: 'Danh sách: Linh kiện đã hoàn thành', filter: () => filteredData.filter(d => d._isShipped)}
    ];
    cards.forEach(c => {
        const el = document.getElementById(c.id);
        if (el) el.addEventListener('click', () => showDetails(c.filter(), c.title));
    });
}

async function processFile(file) {
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array', cellDates: true });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
            
            let hIdx = 0;
            for(let i=0; i<Math.min(rows.length, 20); i++) {
                const line = rows[i].join("");
                if (line.includes("Ngày") || line.includes("Số")) { hIdx = i; break; }
            }

            const json = XLSX.utils.sheet_to_json(sheet, { range: hIdx, defval: "" });
            rawData = json.map(row => {
                const item = {};
                Object.keys(row).forEach(k => item[String(k).trim()] = row[k]);
                const sd = parseExcelDate(item["Ngày"] || item["Ngày đặt"]);
                const ed = parseExcelDate(item["Ngày xuất"]);
                const isShipped = String(item["Ngày xuất"] || "").trim() !== "" && String(item["Ngày xuất"]).trim() !== "0";
                return {
                    ...item, 'Ngày': sd, 'Mục đích xuất': item["Mục đích xuất"] || "Khác",
                    _isShipped: isShipped, _status: isShipped ? "Đã xuất" : "Chưa xuất",
                    _kpiHours: (isShipped && sd && ed) ? Math.abs(ed-sd)/(1000*3600) : null
                };
            });

            filteredData = [...rawData];
            updatePurposeDropdown();

            uploadHistory.unshift({ time: new Date().toLocaleString('vi-VN'), file: file.name, count: rawData.length, user: userRole === 'admin' ? "Admin" : "Guest" });
            
            await localforage.setItem('uploadHistory', uploadHistory);
            await localforage.setItem('componentData', rawData);
            
            showView('dashboard');
            renderDashboard();
        } catch (err) { alert("Lỗi: " + err.message); }
    };
    reader.readAsArrayBuffer(file);
}

function showView(view, track = true) {
    currentView = view;
    if (track) viewHistory.push(view);
    
    const views = ['landing-view', 'dashboard-view', 'kpi-analysis-view', 'purpose-analysis-view', 'history-view', 'settings-view'];
    views.forEach(v => {
        const el = document.getElementById(v);
        if (el) el.style.display = (v.startsWith(view)) ? 'flex' : 'none';
    });

    document.getElementById('global-filter-bar').style.display = view === 'landing' ? 'none' : 'flex';
    document.getElementById('export-all-excel').style.display = view === 'dashboard' ? 'flex' : 'none';

    document.querySelectorAll('nav a').forEach(a => a.classList.remove('active'));
    const navId = { 'dashboard': 'nav-home', 'kpi': 'nav-kpi', 'purpose': 'nav-purpose', 'history': 'nav-history', 'settings': 'nav-settings' }[view];
    if (navId) document.getElementById(navId).classList.add('active');
    
    // Header labels
    const labels = { 'dashboard': 'Tổng quan hệ thống', 'kpi': 'Phân tích KPI', 'purpose': 'Mục đích xuất linh kiện', 'history': 'Nhật ký hoạt động', 'settings': 'Cài đặt hệ thống' };
    if (labels[view]) document.getElementById('page-title').textContent = labels[view];
    
    if (window.lucide) lucide.createIcons();
}

function applySettings(s) {
    if (!s) return;
    document.documentElement.style.setProperty('--main-font', s.font);
    document.documentElement.style.setProperty('--main-font-size', s.fontSize);
    document.documentElement.style.setProperty('--app-bg', s.bg);
}

function renderDashboard() {
    const total = filteredData.length || 1;
    const shipped = filteredData.filter(d => d._isShipped);
    const pending = filteredData.length - shipped.length;
    const avg = shipped.filter(d => d._kpiHours !== null).reduce((a,b) => a + b._kpiHours, 0) / (shipped.filter(d => d._kpiHours !== null).length || 1) / 24;

    document.getElementById('stat-total').textContent = filteredData.length.toLocaleString();
    document.getElementById('stat-shipped').textContent = shipped.length.toLocaleString();
    document.getElementById('stat-pending').textContent = pending.toLocaleString();
    document.getElementById('stat-kpi').textContent = avg.toFixed(1) + 'd';
    
    document.getElementById('shipped-percent').textContent = (shipped.length/total*100).toFixed(0) + '%';
    document.getElementById('pending-percent').textContent = (pending/total*100).toFixed(0) + '%';

    renderTrendChart();
    renderPurposeChart();
}

function renderTrendChart() {
    const dates = {};
    filteredData.forEach(x => {
        const t = x['Ngày'].toLocaleDateString('vi-VN');
        if (!dates[t]) dates[t] = { total: 0, shipped: 0, rawDate: x['Ngày'] };
        dates[t].total++;
        if (x._isShipped) dates[t].shipped++;
    });

    const sortedLabels = Object.keys(dates).sort((a, b) => dates[a].rawDate - dates[b].rawDate);
    const totalData = sortedLabels.map(l => dates[l].total);
    const shippedData = sortedLabels.map(l => dates[l].shipped);

    const ctx = document.getElementById('trendChart').getContext('2d');
    if (chartInstances.trend) chartInstances.trend.destroy();
    chartInstances.trend = new Chart(ctx, { 
        type: 'line', 
        data: { 
            labels: sortedLabels, 
            datasets: [
                { 
                    label: 'Số ca yêu cầu', 
                    data: totalData, 
                    borderColor: '#6366f1', 
                    backgroundColor: 'rgba(99, 102, 241, 0.1)', 
                    fill: true, 
                    tension: 0.4 
                },
                { 
                    label: 'Số ca đã gửi', 
                    data: shippedData, 
                    borderColor: '#10b981', 
                    backgroundColor: 'transparent', 
                    borderDash: [5, 5],
                    fill: false, 
                    tension: 0.4 
                }
            ] 
        }, 
        options: { 
            responsive: true, maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'top', labels: { color: '#fff' } },
                datalabels: { display: false } // Hide labels to avoid clutter
            },
            scales: {
                x: { ticks: { color: '#94a3b8', maxRotation: 45, minRotation: 45 } },
                y: { ticks: { color: '#94a3b8' }, beginAtZero: true }
            },
            onClick: (e, elements) => {
                if (elements.length > 0) {
                    const idx = elements[0].index;
                    const dateStr = sortedLabels[idx];
                    const details = filteredData.filter(x => x['Ngày'].toLocaleDateString('vi-VN') === dateStr);
                    showDetails(details, `Ngày ${dateStr}`);
                }
            }
        } 
    });
}

function renderPurposeChart() {
    const c = {}; filteredData.forEach(x => { const p = x['Mục đích xuất'] || "Khác"; c[p] = (c[p] || 0) + 1; });
    const total = Object.values(c).reduce((a,b)=>a+b, 0);
    const ctx = document.getElementById('purposeChart').getContext('2d');
    if (chartInstances.purpose) chartInstances.purpose.destroy();
    chartInstances.purpose = new Chart(ctx, { 
        type: 'pie', 
        data: { labels: Object.keys(c), datasets: [{ data: Object.values(c), backgroundColor: ['#6366f1', '#ec4899', '#8b5cf6', '#f59e0b', '#10b981'] }] }, 
        options: { 
            responsive: true, maintainAspectRatio: false, 
            plugins: { 
                legend: { position: 'bottom', labels: { color: '#fff', usePointStyle: true, padding: 10, font: { size: 10 } } },
                datalabels: { formatter: (v) => v > (total*0.05) ? `${(v/total*100).toFixed(0)}%` : '', color: '#fff', font: { weight: 'bold', size: 11 } }
            },
            onClick: (e, elements) => {
                if (elements.length > 0) {
                    const idx = elements[0].index;
                    const label = Object.keys(c)[idx];
                    const details = filteredData.filter(x => (x['Mục đích xuất'] || "Khác") === label);
                    showDetails(details, `Mục đích: ${label}`);
                }
            }
        } 
    });
}

function renderKPIAnalysis() {
    const shipped = filteredData.filter(d => d._isShipped && d._kpiHours !== null);
    const buckets = { '0-12h': [0,12], '12-24h': [12,24], '24-48h': [24,48], '48-72h': [48,72], '>72h': [72,99999] };
    const counts = {}; Object.keys(buckets).forEach(k => counts[k] = 0);
    
    shipped.forEach(d => {
        for (const k in buckets) {
            if (d._kpiHours > buckets[k][0] && d._kpiHours <= buckets[k][1]) { counts[k]++; break; }
        }
    });

    const totalShipped = shipped.length || 1;
    const ctx1 = document.getElementById('kpiDistChart').getContext('2d');
    if (chartInstances.kpiDist) chartInstances.kpiDist.destroy();
    chartInstances.kpiDist = new Chart(ctx1, { 
        type: 'bar', 
        data: { labels: Object.keys(counts), datasets: [{ label: 'Số ca', data: Object.values(counts), backgroundColor: '#6366f1' }] }, 
        options: { 
            responsive: true, maintainAspectRatio: false,
            plugins: {
                datalabels: { 
                    color: '#fff', 
                    font: { weight: 'bold' },
                    formatter: (v) => v > 0 ? `${v}\n(${(v/totalShipped*100).toFixed(1)}%)` : ''
                }
            },
            onClick: (e, elements) => {
                if (elements.length > 0) {
                    const idx = elements[0].index;
                    const key = Object.keys(counts)[idx];
                    const range = buckets[key];
                    const details = shipped.filter(x => x._kpiHours > range[0] && x._kpiHours <= range[1]);
                    showDetails(details, `Khoảng thời gian: ${key}`);
                }
            }
        } 
    });

    const dailyShipped = {};
    shipped.forEach(d => {
        const dateStr = parseExcelDate(d["Ngày xuất"]).toLocaleDateString('vi-VN');
        if (!dailyShipped[dateStr]) dailyShipped[dateStr] = new Set();
        dailyShipped[dateStr].add(d["Số"]);
    });
    
    const topDays = Object.keys(dailyShipped)
        .map(date => ({ date, count: dailyShipped[date].size }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);
    
    const ctx2 = document.getElementById('kpiStationChart').getContext('2d');
    if (chartInstances.kpiStation) chartInstances.kpiStation.destroy();
    chartInstances.kpiStation = new Chart(ctx2, { 
        type: 'bar', 
        data: { 
            labels: topDays.map(d => d.date), 
            datasets: [{ label: 'Số đơn đã gửi', data: topDays.map(d => d.count), backgroundColor: '#10b981' }] 
        }, 
        options: { 
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            plugins: {
                datalabels: { color: '#fff', font: { weight: 'bold' }, anchor: 'end', align: 'start' }
            },
            onClick: (e, elements) => {
                if (elements.length > 0) {
                    const idx = elements[0].index;
                    const dStr = topDays[idx].date;
                    const details = shipped.filter(x => parseExcelDate(x["Ngày xuất"]).toLocaleDateString('vi-VN') === dStr);
                    showDetails(details, `Ngày xuất: ${dStr}`);
                }
            }
        } 
    });
}

function renderPurposeAnalysis() {
    const c = {}; filteredData.forEach(d => { const p = d['Mục đích xuất'] || "Khác"; if(!c[p]) c[p]={r:0,s:0}; c[p].r++; if(d._isShipped) c[p].s++; });
    const total = filteredData.length || 1;
    document.getElementById('purpose-analysis-body').innerHTML = Object.keys(c).map(p => {
        const reqP = (c[p].r/total*100).toFixed(1); const shipP = (c[p].s/c[p].r*100).toFixed(1);
        return `<tr><td>${p}</td><td>${c[p].r.toLocaleString()}</td><td><div class="badge">${reqP}%</div></td><td>${c[p].s.toLocaleString()}</td><td><div class="badge">${shipP}%</div></td><td>${shipP>=95?'Xong':'Chờ'}</td></tr>`;
    }).join('');
}

function renderHistory() {
    document.getElementById('history-list-body').innerHTML = uploadHistory.map(h => `<tr><td>${h.time}</td><td style="color:var(--primary)">${h.file}</td><td>${h.count}</td><td><span class="badge">${h.user}</span></td><td><button class="btn btn-outline btn-sm"><i data-lucide="rotate-ccw"></i></button></td></tr>`).join('');
    if (window.lucide) lucide.createIcons();
}

function showDetails(data, title) {
    document.getElementById('details-title').textContent = title;
    document.getElementById('table-head').innerHTML = COLUMNS.map(c => `<th>${c}</th>`).join('') + '<th>Trạng thái</th>';
    document.getElementById('table-body').innerHTML = data.slice(0, 500).map(r => `<tr>${COLUMNS.map(c => `<td>${r[c] instanceof Date ? r[c].toLocaleDateString('vi-VN') : (r[c]||"")}</td>`).join('')}<td><span class="badge ${r._isShipped?'badge-success':'badge-danger'}">${r._status}</span></td></tr>`).join('');
    currentDetailData = data;
    document.getElementById('details-modal').style.display = 'flex';
    if (window.lucide) lucide.createIcons();
}

function parseExcelDate(v) { if (v instanceof Date) return v; if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400 * 1000)); return v ? new Date(v) : new Date(); }

function updatePurposeDropdown() {
    const purposes = [...new Set(rawData.map(d => d['Mục đích xuất']))].filter(Boolean).sort();
    const pSelect = document.getElementById('filter-purpose');
    if (pSelect) {
        pSelect.innerHTML = '<option value="">Tất cả mục đích</option>' + 
            purposes.map(p => `<option value="${p}">${p}</option>`).join('');
    }
}

function applyFilters() {
    const t = document.getElementById('search-input').value.toLowerCase().trim();
    const p = document.getElementById('filter-purpose').value;
    const s = document.getElementById('filter-start-date').value ? new Date(document.getElementById('filter-start-date').value) : null;
    const e = document.getElementById('filter-end-date').value ? new Date(document.getElementById('filter-end-date').value) : null;
    
    filteredData = rawData.filter(d => { 
        const txt = `${d["Tên trạm"]} ${d["Mã hàng"]} ${d["Số Serial"]}`.toLowerCase(); 
        const dateMatch = (!s || d["Ngày"] >= s) && (!e || d["Ngày"] <= e);
        const purposeMatch = !p || d['Mục đích xuất'] === p;
        return (!t || txt.includes(t)) && dateMatch && purposeMatch; 
    });

    // Re-render current view
    if (currentView === 'dashboard') renderDashboard();
    else if (currentView === 'kpi') renderKPIAnalysis();
    else if (currentView === 'purpose') renderPurposeAnalysis();
}

function exportToPdf(data) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('l', 'pt', 'a4');
    
    doc.setFontSize(16);
    doc.text("BAO CAO CHI TIET LINH KIEN", 40, 40);
    doc.setFontSize(10);
    doc.text(`Ngay xuat: ${new Date().toLocaleString('vi-VN')}`, 40, 60);

    const tableData = data.slice(0, 500).map(d => [
        d["Ngày"] instanceof Date ? d["Ngày"].toLocaleDateString('vi-VN') : "",
        d["Số"] || "",
        d["Tên trạm"] || "",
        d["Mã hàng"] || "",
        d["Tên hàng hoá"] || "",
        d["Số lượng đặt"] || "",
        d["Mục đích xuất"] || "",
        d._status
    ]);

    doc.autoTable({
        head: [["Ngày", "Số", "Trạm", "Mã hàng", "Tên hàng", "SL", "Mục đích", "Trạng thái"]],
        body: tableData,
        startY: 80,
        theme: 'grid',
        styles: { fontSize: 7, font: 'Inter' },
        headStyles: { fillColor: [99, 102, 241] }
    });

    doc.save(`BaoCao_${Date.now()}.pdf`);
}

function exportToExcel(data) {
    const ws = XLSX.utils.json_to_sheet(data.map(d => { const r = {}; COLUMNS.forEach(c => r[c] = (d[c] instanceof Date ? d[c].toLocaleDateString('vi-VN') : d[c])); r["Trạng thái"] = d._status; return r; }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Dữ liệu");
    XLSX.writeFile(wb, `BaoCao_${Date.now()}.xlsx`);
}
