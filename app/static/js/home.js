// ══════════════════════════════════════════════════════════════════════════════
//  home.js  —  Liberty Mills Analytics Dashboard
// ══════════════════════════════════════════════════════════════════════════════

'use strict';

let throughputChart = null;
let capacityChart   = null;

// ── Bootstrap ─────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
    initCharts();
    loadAll();
    setupNotes();
    setupLogout();
    setupCardHovers();

    // Auto-refresh every 30 s
    setInterval(loadAll, 30_000);
});

// ── Load All ──────────────────────────────────────────────────────────────────

async function loadAll() {
    await Promise.all([
        loadStats(),
        loadThroughput(),
        loadNotes(),
        loadRecentActivity(),
    ]);
    setEl('lastUpdated', 'Last updated: ' + new Date().toLocaleTimeString());
}

// ── KPI Stats ─────────────────────────────────────────────────────────────────

async function loadStats() {
    try {
        const json = await apiFetch('/api/analytics/stats');
        if (!json.success) return;
        renderStats(json.data);
        updateCapacityChart(json.data);
    } catch (e) {
        console.error('[analytics] loadStats:', e);
    }
}

function renderStats(d) {
    // Forms today
    setEl('statFormsToday', fmt(d.forms_today));
    setEl('formsTodayText', `${fmt(d.forms_today)} forms today`);

    // Barcodes today + change vs average
    setEl('statBarcodesToday', fmt(d.barcodes_today));
    setEl('barcodesScannedText', `${fmt(d.barcodes_today)} scanned today`);

    const bcrEl = document.getElementById('barcodeChangeRow');
    if (bcrEl) {
        const pct = d.barcodes_avg_diff;
        if (Math.abs(pct) < 0.01) {
            bcrEl.innerHTML = `<span class="text-xs text-gray-500">
                <i class="fas fa-minus mr-1"></i>On par with daily average (avg: ${fmt(d.barcodes_avg)})
            </span>`;
        } else if (pct > 0) {
            bcrEl.innerHTML = `<span class="text-xs font-semibold text-green-600 flex items-center gap-1">
                <i class="fas fa-arrow-up"></i>+${pct}% above daily average (avg: ${fmt(d.barcodes_avg)})
            </span>`;
        } else {
            bcrEl.innerHTML = `<span class="text-xs font-semibold text-red-500 flex items-center gap-1">
                <i class="fas fa-arrow-down"></i>${pct}% below daily average (avg: ${fmt(d.barcodes_avg)})
            </span>`;
        }
    }

    // Machine utilization
    setEl('statMachineUtil', `${d.machine_util_pct}%`);
    setEl('statMachineDetail',
        `${fmt(d.active_processes)} of ${fmt(d.total_processes)} processes active`);

    // Total processes
    setEl('statTotalProcesses', fmt(d.total_processes));
    setEl('statActiveDetail',
        `${fmt(d.active_processes)} active · ${fmt(d.idle_processes)} idle`);

    // Nav card sub-texts
    setEl('activeProcessesText', `${fmt(d.active_processes)} active processes`);
}

// ── Charts ────────────────────────────────────────────────────────────────────

function initCharts() {
    // ─── Throughput bar chart ────────────────────────────────────────────────
    const tCtx = document.getElementById('throughputChart')?.getContext('2d');
    if (tCtx) {
        throughputChart = new Chart(tCtx, {
            type: 'bar',
            data: {
                labels: [],
                datasets: [
                    {
                        label:           'Batches Processed',
                        data:            [],
                        backgroundColor: 'rgba(99,102,241,0.82)',
                        borderColor:     'rgba(99,102,241,1)',
                        borderWidth:     1.5,
                        borderRadius:    6,
                        borderSkipped:   false,
                    },
                    {
                        label:           'Barcodes Scanned',
                        data:            [],
                        backgroundColor: 'rgba(167,139,250,0.55)',
                        borderColor:     'rgba(167,139,250,0.9)',
                        borderWidth:     1.5,
                        borderRadius:    6,
                        borderSkipped:   false,
                    },
                    {
                        label:           'Forms Filled',
                        data:            [],
                        backgroundColor: 'rgba(52,211,153,0.65)',
                        borderColor:     'rgba(16,185,129,0.9)',
                        borderWidth:     1.5,
                        borderRadius:    6,
                        borderSkipped:   false,
                    },
                ],
            },
            options: {
                responsive:          true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            title: items => items[0]?.label || '',
                            label: item  => ` ${item.dataset.label}: ${item.parsed.y}`,
                        },
                    },
                },
                scales: {
                    x: {
                        grid:  { display: false },
                        ticks: { font: { size: 11 }, color: '#6b7280' },
                    },
                    y: {
                        grid:          { color: 'rgba(0,0,0,0.05)' },
                        ticks:         { precision: 0, font: { size: 11 }, color: '#6b7280' },
                        beginAtZero:   true,
                    },
                },
            },
        });
    }

    // ─── Capacity doughnut chart ─────────────────────────────────────────────
    const cCtx = document.getElementById('capacityChart')?.getContext('2d');
    if (cCtx) {
        capacityChart = new Chart(cCtx, {
            type: 'doughnut',
            data: {
                labels:   ['Active', 'Idle'],
                datasets: [{
                    data:            [0, 1],
                    backgroundColor: ['rgba(16,185,129,0.85)', 'rgba(229,231,235,0.9)'],
                    borderColor:     ['rgba(16,185,129,1)',    'rgba(209,213,219,1)'],
                    borderWidth:     2,
                    hoverOffset:     8,
                }],
            },
            options: {
                responsive:          true,
                maintainAspectRatio: false,
                cutout:              '68%',
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: item => ` ${item.label}: ${item.parsed} process slot(s)`,
                        },
                    },
                },
            },
        });
    }
}

async function loadThroughput() {
    try {
        const json = await apiFetch('/api/analytics/throughput');
        if (!json.success || !throughputChart) return;

        const d = json.data;
        throughputChart.data.labels               = d.map(r => r.date);
        throughputChart.data.datasets[0].data     = d.map(r => r.batches);
        throughputChart.data.datasets[1].data     = d.map(r => r.barcodes);
        throughputChart.data.datasets[2].data     = d.map(r => r.forms);
        throughputChart.update('none');
    } catch (e) {
        console.error('[analytics] loadThroughput:', e);
    }
}

function updateCapacityChart(d) {
    if (!capacityChart) return;
    const active = d.active_processes;
    const idle   = d.idle_processes;

    capacityChart.data.datasets[0].data = [active, idle === 0 && active === 0 ? 1 : idle];
    capacityChart.data.datasets[0].backgroundColor = active === 0
        ? ['rgba(209,213,219,0.5)', 'rgba(229,231,235,0.9)']
        : ['rgba(16,185,129,0.85)', 'rgba(229,231,235,0.9)'];
    capacityChart.update('none');

    // Legend
    const legend = document.getElementById('capacityLegend');
    if (!legend) return;
    legend.innerHTML = `
        <div class="flex items-center justify-between text-sm py-1">
            <span class="flex items-center gap-2">
                <span class="w-3 h-3 rounded-full bg-green-500 inline-block flex-shrink-0"></span>
                <span class="text-gray-600">Active Processes</span>
            </span>
            <span class="font-bold text-green-600">${active}</span>
        </div>
        <div class="flex items-center justify-between text-sm py-1">
            <span class="flex items-center gap-2">
                <span class="w-3 h-3 rounded-full bg-gray-300 inline-block flex-shrink-0"></span>
                <span class="text-gray-600">Idle Processes</span>
            </span>
            <span class="font-bold text-gray-400">${idle}</span>
        </div>
        <div class="flex items-center justify-between text-sm pt-2 mt-1 border-t border-gray-100">
            <span class="text-gray-500 font-medium">Utilization Rate</span>
            <span class="font-extrabold text-gray-800">${d.machine_util_pct}%</span>
        </div>
    `;
}

// ── Notes ─────────────────────────────────────────────────────────────────────

function setupNotes() {
    const btn = document.getElementById('saveNoteBtn');
    const inp = document.getElementById('noteInput');

    if (btn) btn.addEventListener('click', saveNote);
    if (inp) {
        inp.addEventListener('keydown', e => {
            if (e.ctrlKey && e.key === 'Enter') saveNote();
        });
    }
}

async function loadNotes() {
    try {
        const json      = await apiFetch('/api/analytics/notes');
        const container = document.getElementById('notesContainer');
        if (!container) return;

        if (!json.success || !json.data || json.data.length === 0) {
            container.innerHTML = `
                <div class="text-center text-gray-400 py-8">
                    <i class="fas fa-sticky-note text-3xl mb-3 opacity-30"></i>
                    <p class="text-sm">No notes yet — add one above.</p>
                </div>`;
            return;
        }

        // Show only last 5
        const notes = json.data.slice(0, 5);
        container.innerHTML = notes.map((n, i) => `
            <div class="note-card glass-card rounded-xl p-4 border-l-4 ${i === 0 ? 'border-blue-400' : 'border-gray-200 opacity-90'}">
                <p class="text-gray-800 text-sm leading-relaxed whitespace-pre-wrap">${escHtml(n.note_text)}</p>
                <div class="flex items-center gap-2 mt-2 text-xs text-gray-400">
                    <i class="fas fa-clock"></i>
                    <span>${n.created_at}</span>
                    ${i === 0
                        ? '<span class="ml-1 bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full font-semibold">Latest</span>'
                        : ''}
                </div>
            </div>
        `).join('');
    } catch (e) {
        console.error('[analytics] loadNotes:', e);
    }
}

async function saveNote() {
    const inp  = document.getElementById('noteInput');
    const btn  = document.getElementById('saveNoteBtn');
    const text = inp?.value?.trim() ?? '';

    if (!text) {
        inp?.classList.add('ring-2', 'ring-red-300');
        setTimeout(() => inp?.classList.remove('ring-2', 'ring-red-300'), 1500);
        return;
    }

    btn.disabled    = true;
    btn.innerHTML   = '<i class="fas fa-spinner fa-spin mr-1.5"></i>Saving…';

    try {
        const json = await apiFetch('/api/analytics/notes', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ note_text: text }),
        });

        if (json.success) {
            inp.value = '';
            await loadNotes();
            showToast('Note saved!', 'success');
        } else {
            showToast(json.message || 'Failed to save note', 'error');
        }
    } catch (e) {
        showToast('Network error while saving note', 'error');
    } finally {
        btn.disabled  = false;
        btn.innerHTML = '<i class="fas fa-save mr-1.5"></i>Save Note';
    }
}

// ── Recent Activity ───────────────────────────────────────────────────────────

async function loadRecentActivity() {
    try {
        const json      = await apiFetch('/api/home/recent-activity?limit=4');
        const container = document.getElementById('recentActivityContainer');
        if (!container) return;

        if (!json.success || !json.data || json.data.length === 0) {
            container.innerHTML = `<div class="flex items-center justify-center p-8 text-gray-400">
                <p>No recent activity</p></div>`;
            return;
        }

        container.innerHTML = json.data.map(a => {
            const iconCls = activityIconClass(a.event_type);
            const bgCls   = activityBgClass(a.event_type);
            const icon    = activityIcon(a.event_type);
            return `
            <div class="flex items-center p-4 rounded-xl ${bgCls} border border-opacity-50">
                <div class="w-10 h-10 rounded-full ${iconCls} flex items-center justify-center mr-4 flex-shrink-0">
                    <i class="${icon}"></i>
                </div>
                <div class="flex-1 min-w-0">
                    <p class="font-medium text-gray-900 truncate">${a.activity_title || 'Activity'}</p>
                    <p class="text-sm text-gray-500 truncate">${a.activity_description || ''}</p>
                </div>
                <span class="text-xs text-gray-400 ml-3 whitespace-nowrap">${a.time_ago || 'Just now'}</span>
            </div>`;
        }).join('');
    } catch (e) {
        console.error('[analytics] loadRecentActivity:', e);
    }
}

function activityIconClass(t) {
    return ({ trolley_attached: 'gradient-primary text-white', process_input: 'gradient-success text-white', process_output: 'gradient-success text-white', trolley_transferred: 'gradient-info text-gray-900' })[t] || 'gradient-secondary text-gray-900';
}
function activityBgClass(t) {
    return ({ trolley_attached: 'bg-blue-50 border-blue-100', process_input: 'bg-green-50 border-green-100', process_output: 'bg-green-50 border-green-100', trolley_transferred: 'bg-purple-50 border-purple-100' })[t] || 'bg-gray-50 border-gray-100';
}
function activityIcon(t) {
    return ({ trolley_attached: 'fas fa-plus', process_input: 'fas fa-play', process_output: 'fas fa-check', trolley_transferred: 'fas fa-exchange-alt' })[t] || 'fas fa-circle';
}

// ── Logout ────────────────────────────────────────────────────────────────────

function setupLogout() {
    document.getElementById('logoutBtn')?.addEventListener('click', () => {
        if (confirm('Are you sure you want to logout from Liberty Textile Batch Management System?')) {
            localStorage.removeItem('user');
            localStorage.removeItem('token');
            window.location.href = '/login.html';
        }
    });
}

// ── Card Hover ────────────────────────────────────────────────────────────────

function setupCardHovers() {
    document.querySelectorAll('.card-hover').forEach(el => {
        el.addEventListener('mouseenter', () => el.style.transform = 'translateY(-6px)');
        el.addEventListener('mouseleave', () => el.style.transform = 'translateY(0)');
    });
}

// ── Toast Notification ────────────────────────────────────────────────────────

function showToast(message, type = 'success') {
    document.getElementById('_toast')?.remove();
    const t = document.createElement('div');
    t.id        = '_toast';
    t.className = `fixed bottom-6 right-6 z-[9999] px-5 py-3 rounded-xl shadow-2xl text-white text-sm font-semibold flex items-center gap-2 toast-slide
        ${type === 'success' ? 'bg-green-600' : 'bg-red-500'}`;
    t.innerHTML = `<i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i>${message}`;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3200);
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function setEl(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val ?? '—';
}

function fmt(n) {
    return (n ?? 0).toLocaleString();
}

function escHtml(str) {
    return (str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function apiFetch(url, opts = {}) {
    const res = await fetch(url, opts);
    if (!res.ok) throw new Error(`HTTP ${res.status} — ${url}`);
    return res.json();
}
