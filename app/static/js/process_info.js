document.addEventListener('DOMContentLoaded', function() {
    fetchProcessData();
    fetchCompletedData();
    setupEventListeners();

    setInterval(() => {
        console.log('Auto-refreshing process data...');
        fetchProcessData();
        fetchCompletedData();
    }, 120000);
});

let processData = [];
let completedData = [];
let currentTab = 'active';

function setupEventListeners() {
    document.getElementById('refreshBtn').addEventListener('click', () => {
        fetchProcessData();
        fetchCompletedData();
    });
    document.getElementById('searchInput').addEventListener('input', handleSearch);

    const tabActiveBtn = document.getElementById('tabActiveBtn');
    const tabCompletedBtn = document.getElementById('tabCompletedBtn');

    if (tabActiveBtn) tabActiveBtn.addEventListener('click', switchToActiveTab);
    if (tabCompletedBtn) tabCompletedBtn.addEventListener('click', switchToCompletedTab);

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', function() {
            if (confirm('Are you sure you want to logout?')) {
                localStorage.removeItem('user');
                window.location.href = 'login.html';
            }
        });
    }
}

function switchToActiveTab() {
    currentTab = 'active';
    document.getElementById('tabActiveBtn').classList.add('tab-active', 'text-primary');
    document.getElementById('tabActiveBtn').classList.remove('text-muted-foreground');
    document.getElementById('tabCompletedBtn').classList.remove('tab-active', 'text-primary');
    document.getElementById('tabCompletedBtn').classList.add('text-muted-foreground');
    document.getElementById('tabActiveContent').classList.remove('hidden');
    document.getElementById('tabCompletedContent').classList.add('hidden');
    document.getElementById('searchInput').placeholder = 'Search by Trolley barcode or Process name...';
}

function switchToCompletedTab() {
    currentTab = 'completed';
    document.getElementById('tabCompletedBtn').classList.add('tab-active', 'text-primary');
    document.getElementById('tabCompletedBtn').classList.remove('text-muted-foreground');
    document.getElementById('tabActiveBtn').classList.remove('tab-active', 'text-primary');
    document.getElementById('tabActiveBtn').classList.add('text-muted-foreground');
    document.getElementById('tabCompletedContent').classList.remove('hidden');
    document.getElementById('tabActiveContent').classList.add('hidden');
    document.getElementById('searchInput').placeholder = 'Search by trolley barcode, process or lot number...';
    fetchCompletedData();
}

// ─── Active Processes ────────────────────────────────────────────────────────

async function fetchProcessData() {
    const container = document.getElementById('processCardsContainer');
    container.innerHTML = `
        <div class="col-span-full text-center py-12">
            <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto mb-4"></div>
            <p class="text-muted-foreground">Loading process data...</p>
        </div>`;

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        const response = await fetch('/api/process/active', { signal: controller.signal });
        clearTimeout(timeoutId);

        if (!response.ok) throw new Error(`Server returned ${response.status}: ${response.statusText}`);

        const result = await response.json();

        if (result.success) {
            processData = result.data;
            renderProcessCards(processData);
        } else {
            const msg = result.message || 'Failed to fetch process data';
            showToast('Error', msg, 'error');
            container.innerHTML = `<div class="col-span-full text-center py-8 text-red-500">${msg}</div>`;
        }
    } catch (error) {
        const msg = error.name === 'AbortError' ? 'Request timeout' :
                    error instanceof TypeError ? 'Network error - unable to reach server' :
                    error.message || 'Unknown error';
        showToast('Error', msg, 'error');
        container.innerHTML = `<div class="col-span-full text-center py-8 text-red-500">${msg}</div>`;
    }
}

function renderProcessCards(data) {
    const container = document.getElementById('processCardsContainer');

    // Update summary stats
    const total = data.length;
    const active = data.filter(p => p.state === 'IN_PROCESS').length;
    const totalTrolleys = data.reduce((sum, p) => sum + (p.trolleys ? p.trolleys.length : 0), 0);
    document.getElementById('totalProcesses').textContent = total;
    document.getElementById('activeCount').textContent = active;
    document.getElementById('totalTrolleysConnected').textContent = totalTrolleys;

    if (data.length === 0) {
        container.innerHTML = `
            <div class="col-span-full text-center py-12">
                <svg class="w-16 h-16 mx-auto mb-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                </svg>
                <p class="text-lg font-semibold text-foreground mb-1">No Processes Found</p>
                <p class="text-muted-foreground">All processes will appear here.</p>
            </div>`;
        return;
    }

    container.innerHTML = data.map(process => {
        const isActive = process.state === 'IN_PROCESS';
        const isCompleted = process.state === 'COMPLETED';
        const statusBadge = isActive
            ? `<span class="badge badge-info">Active</span>`
            : isCompleted
                ? `<span class="badge badge-success">Completed</span>`
                : `<span class="badge badge-secondary">Idle</span>`;

        const cardBorderColor = isActive ? 'border-blue-400/40' : (isCompleted ? 'border-green-400/40' : 'border-slate-400/40');
        const cardTopBar = isActive ? 'bg-blue-500' : (isCompleted ? 'bg-green-500' : 'bg-slate-400');

        const trolleys = process.trolleys || [];
        const trolleyCount = trolleys.length;

        // Latest trolley time info
        const latestTrolley = trolleys.length > 0 ? trolleys[trolleys.length - 1] : null;
        const timeConnected = latestTrolley
            ? (latestTrolley.attached_at || process.start_time || '-')
            : (process.start_time || '-');
        const timeDispatched = process.end_time || '-';

        const processName = process.process_name && process.process_name.trim()
            ? process.process_name
            : '<span class="italic text-muted-foreground">Unnamed Process</span>';

        // Trolley chips
        const trolleyChips = trolleyCount > 0
            ? trolleys.map(t => {
                const chipColor = t.state === 'IN_PROCESS'
                    ? 'bg-blue-100 text-blue-700 border border-blue-200'
                    : 'bg-green-100 text-green-700 border border-green-200';
                return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${chipColor}">
                    <span class="w-1.5 h-1.5 rounded-full ${t.state === 'IN_PROCESS' ? 'bg-blue-500' : 'bg-green-500'}"></span>
                    ${t.trolley_barcode}
                </span>`;
            }).join('')
            : `<span class="text-xs text-muted-foreground italic">No trolleys connected</span>`;

        return `
            <div class="bg-card border ${cardBorderColor} rounded-xl shadow-sm hover:shadow-md transition-shadow duration-200 overflow-hidden">
                <!-- Coloured top accent bar -->
                <div class="h-1 w-full ${cardTopBar}"></div>

                <div class="p-5">
                    <!-- Header row: barcode + status -->
                    <div class="flex items-start justify-between gap-3 mb-4">
                        <div>
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Process Barcode</p>
                            <p class="text-lg font-bold text-foreground font-mono">${process.barcode}</p>
                        </div>
                        <div class="shrink-0 mt-1">${statusBadge}</div>
                    </div>

                    <!-- Process name -->
                    <div class="mb-4">
                        <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Process Name</p>
                        <p class="text-sm font-semibold text-primary">${processName}</p>
                    </div>

                    <!-- Trolley count -->
                    <div class="flex items-center gap-2 mb-4">
                        <div class="flex items-center gap-2 bg-primary/10 rounded-lg px-3 py-2">
                            <svg class="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10h10a2 2 0 002-2V9a2 2 0 00-2-2H9m0 10V7m0 0h10"></path>
                            </svg>
                            <span class="text-sm font-bold text-primary">${trolleyCount}</span>
                            <span class="text-xs text-muted-foreground">trolley${trolleyCount !== 1 ? 's' : ''}</span>
                        </div>
                    </div>

                    <!-- Connected trolleys -->
                    <div class="mb-4">
                        <p class="text-xs text-muted-foreground uppercase tracking-wider mb-2">Connected Trolleys</p>
                        <div class="flex flex-wrap gap-1.5">
                            ${trolleyChips}
                        </div>
                    </div>

                    <!-- Divider -->
                    <div class="border-t border-border my-3"></div>

                    <!-- Time info -->
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Time Connected</p>
                            <p class="text-xs font-medium text-foreground">${timeConnected}</p>
                        </div>
                        <div>
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Time Dispatched</p>
                            <p class="text-xs font-medium text-foreground">${timeDispatched}</p>
                        </div>
                    </div>
                </div>
            </div>`;
    }).join('');
}

// ─── Completed on Trolleys ───────────────────────────────────────────────────

async function fetchCompletedData() {
    const container = document.getElementById('completedCardsContainer');
    if (!container) return;

    container.innerHTML = `
        <div class="col-span-full text-center py-12">
            <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto mb-4"></div>
            <p class="text-muted-foreground">Loading completed processes...</p>
        </div>`;

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        const response = await fetch('/api/process/completed-on-trolleys', { signal: controller.signal });
        clearTimeout(timeoutId);

        if (!response.ok) throw new Error(`Server returned ${response.status}: ${response.statusText}`);

        const result = await response.json();

        if (result.success) {
            completedData = result.data || [];
            renderCompletedCards(completedData, result.stats || {});
        } else {
            const msg = result.message || 'Failed to fetch completed processes';
            showToast('Error', msg, 'error');
            container.innerHTML = `<div class="col-span-full text-center py-8 text-red-500">${msg}</div>`;
        }
    } catch (error) {
        const msg = error.name === 'AbortError' ? 'Request timeout' :
                    error instanceof TypeError ? 'Network error - unable to reach server' :
                    error.message || 'Unknown error';
        showToast('Error', msg, 'error');
        container.innerHTML = `<div class="col-span-full text-center py-8 text-red-500">${msg}</div>`;
    }
}

function renderCompletedCards(data, stats = {}) {
    const container = document.getElementById('completedCardsContainer');
    if (!container) return;

    // Update summary stats
    document.getElementById('totalCompleted').textContent = stats.completed ?? data.filter(item => item.status === 'completed').length;
    document.getElementById('totalInProgressHistory').textContent = stats.in_progress ?? data.filter(item => item.status === 'in_progress').length;

    if (!data || data.length === 0) {
        container.innerHTML = `
            <div class="col-span-full text-center py-12">
                <svg class="w-16 h-16 mx-auto mb-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                </svg>
                <p class="text-lg font-semibold text-foreground mb-1">No Completed Processes</p>
                <p class="text-muted-foreground">Completed processes will appear here once trolleys finish processing.</p>
            </div>`;
        return;
    }

    // Sort newest first by process_end_time / process_start_time fallback
    const sorted = [...data].sort((a, b) => {
        const tA = a.process_end_time || a.process_start_time || '';
        const tB = b.process_end_time || b.process_start_time || '';
        return tB.localeCompare(tA);
    });

    container.innerHTML = sorted.map(item => {
        const eventType = item.event_type || '-';
        const isOutput = eventType === 'process_output';
        const eventBadgeClass = isOutput ? 'badge-info' : 'badge-warning';
        const eventLabel = isOutput ? 'Process Output' : 'Process Input';
        const processName = item.process_name || '-';
        const inputTrolley = item.input_trolley || '-';
        const outputTrolley = item.output_trolley || null;
        const startTime = item.process_start_time || null;
        const endTime = item.process_end_time || null;
        const duration = item.duration || '-';
        const status = item.status || '-';
        const statusBadgeClass = status === 'completed' ? 'badge-success' : 'badge-warning';
        const statusLabel = status === 'completed' ? 'Completed' : 'In Progress';
        const outputTrolleyDisplay = outputTrolley
            ? `<p class="text-sm font-semibold text-foreground">${outputTrolley}</p>`
            : `<p class="text-sm font-semibold text-red-500">NULL</p>`;
        const endTimeDisplay = endTime
            ? `<p class="text-sm font-medium text-foreground">${endTime}</p>`
            : `<p class="text-sm font-medium text-red-500">NULL</p>`;

        return `
            <div class="bg-card border border-green-400/30 rounded-xl shadow-sm hover:shadow-md transition-shadow duration-200 overflow-hidden">
                <div class="h-1 w-full ${isOutput ? 'bg-blue-500' : 'bg-yellow-500'}"></div>

                <div class="p-5">
                    <div class="flex items-start justify-between gap-3 mb-4">
                        <div>
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Event Type</p>
                            <span class="badge ${eventBadgeClass} mt-1">${eventLabel}</span>
                        </div>
                        <span class="badge ${statusBadgeClass} shrink-0 mt-1">${statusLabel}</span>
                    </div>

                    <div class="grid grid-cols-2 gap-3 mb-4">
                        <div>
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Process Name</p>
                            <p class="text-sm font-semibold text-primary">${processName}</p>
                        </div>
                        <div>
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Duration</p>
                            <p class="text-sm font-bold text-green-600">${duration}</p>
                        </div>
                    </div>

                    <div class="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
                        <p class="text-xs text-muted-foreground uppercase tracking-wider mb-1">Input Trolley</p>
                        <p class="text-xl font-extrabold text-foreground font-mono tracking-wide">${inputTrolley}</p>
                    </div>

                    <div class="grid grid-cols-2 gap-3 mb-4">
                        <div class="bg-secondary rounded-lg p-3">
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-1">Output Trolley</p>
                            ${outputTrolleyDisplay}
                        </div>
                        <div class="bg-secondary rounded-lg p-3">
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-1">Status</p>
                            <span class="badge ${statusBadgeClass}">${statusLabel}</span>
                        </div>
                    </div>

                    <div class="border-t border-border my-3"></div>

                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Process Start Time</p>
                            <p class="text-sm font-medium text-foreground">${startTime || '-'}</p>
                        </div>
                        <div>
                            <p class="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Process End Time</p>
                            ${endTimeDisplay}
                        </div>
                    </div>
                </div>
            </div>`;
    }).join('');
}

// ─── Search ──────────────────────────────────────────────────────────────────

function handleSearch(e) {
    const term = e.target.value.toLowerCase();

    if (currentTab === 'active') {
        const filtered = processData.filter(p =>
            p.barcode.toLowerCase().includes(term) ||
            (p.process_name && p.process_name.toLowerCase().includes(term))
        );
        renderProcessCards(filtered);
    } else {
        const filtered = completedData.filter(c =>
            (c.input_trolley && c.input_trolley.toLowerCase().includes(term)) ||
            (c.output_trolley && c.output_trolley.toLowerCase().includes(term)) ||
            (c.process_name && c.process_name.toLowerCase().includes(term)) ||
            (c.status && c.status.toLowerCase().includes(term)) ||
            (c.event_type && c.event_type.toLowerCase().includes(term))
        );
        renderCompletedCards(filtered, {
            completed: filtered.filter(item => item.status === 'completed').length,
            in_progress: filtered.filter(item => item.status === 'in_progress').length
        });
    }
}

// ─── Toast ───────────────────────────────────────────────────────────────────

function showToast(title, message, type = 'info') {
    const toast = document.getElementById('toast');
    const toastTitle = document.getElementById('toastTitle');
    const toastMessage = document.getElementById('toastMessage');
    const toastIcon = document.getElementById('toastIcon');

    toastTitle.textContent = title;
    toastMessage.textContent = message;

    if (type === 'success') {
        toastIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        toastIcon.className = 'w-6 h-6 text-green-500';
    } else if (type === 'error') {
        toastIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        toastIcon.className = 'w-6 h-6 text-red-500';
    } else {
        toastIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        toastIcon.className = 'w-6 h-6 text-blue-500';
    }

    toast.classList.remove('hidden');
    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.classList.add('hidden'), 300);
    }, 3000);
}
