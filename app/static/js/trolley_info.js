document.addEventListener('DOMContentLoaded', function() {
    fetchTrolleyData();
    setupEventListeners();

    // Real-time updates (UI refresh based)
    setInterval(fetchTrolleyData, 10000);
});

let trolleyData = [];
let filteredData = [];
let currentPage = 1;
const itemsPerPage = 8;
let sortColumn = 'trolley_id';
let sortDirection = 'asc';
let viewMode = 'all'; // 'all' | 'in_process' | 'free'

function setupEventListeners() {
    const refreshBtn = document.getElementById('refreshBtn');
    const searchInput = document.getElementById('searchInput');
    const showAllBtn = document.getElementById('showAllBtn');
    const showIdleBtn = document.getElementById('showIdleBtn');
    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');

    if (refreshBtn) refreshBtn.addEventListener('click', () => {
        currentPage = 1;
        fetchTrolleyData();
    });
    if (searchInput) searchInput.addEventListener('input', () => {
        currentPage = 1;
        handleSearch();
    });

    if (showAllBtn) showAllBtn.addEventListener('click', () => {
        viewMode = 'all';
        currentPage = 1;
        updateViewButtons();
        filterAndRender();
    });

    if (showIdleBtn) showIdleBtn.addEventListener('click', () => {
        viewMode = 'free';
        currentPage = 1;
        updateViewButtons();
        filterAndRender();
    });

    if (prevPageBtn) prevPageBtn.addEventListener('click', () => {
        if (currentPage > 1) {
            currentPage--;
            renderCards();
        }
    });

    if (nextPageBtn) nextPageBtn.addEventListener('click', () => {
        const totalPages = Math.ceil(filteredData.length / itemsPerPage);
        if (currentPage < totalPages) {
            currentPage++;
            renderCards();
        }
    });

    updateViewButtons();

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

// Filter by status when clicking on statistic cards
window.filterByStatus = function(status) {
    viewMode = status;
    currentPage = 1;
    updateViewButtons();
    filterAndRender();
};

function updateViewButtons() {
    const showAllBtn = document.getElementById('showAllBtn');
    const showIdleBtn = document.getElementById('showIdleBtn');
    if (!showAllBtn || !showIdleBtn) return;

    const activeClasses = ['btn-primary'];
    const inactiveClasses = ['btn-secondary'];

    if (viewMode === 'all') {
        showAllBtn.classList.remove(...inactiveClasses);
        showAllBtn.classList.add(...activeClasses);
        showIdleBtn.classList.remove(...activeClasses);
        showIdleBtn.classList.add(...inactiveClasses);
    } else if (viewMode === 'free') {
        showIdleBtn.classList.remove(...inactiveClasses);
        showIdleBtn.classList.add(...activeClasses);
        showAllBtn.classList.remove(...activeClasses);
        showAllBtn.classList.add(...inactiveClasses);
    } else {
        showAllBtn.classList.remove(...activeClasses);
        showAllBtn.classList.add(...inactiveClasses);
        showIdleBtn.classList.remove(...activeClasses);
        showIdleBtn.classList.add(...inactiveClasses);
    }

    // Update card highlighting
    updateCardHighlight();
}

function updateCardHighlight() {
    const cards = ['totalCard', 'inProcessCard', 'freeCard'];
    const statusMap = {
        'all': 'totalCard',
        'in_process': 'inProcessCard',
        'free': 'freeCard'
    };

    cards.forEach(cardId => {
        const card = document.getElementById(cardId);
        if (!card) return;

        // Remove any ring/outline highlighting
        card.classList.remove('ring-2', 'ring-primary', 'ring-offset-2');

        // Add highlighting to active card
        if (statusMap[viewMode] === cardId) {
            card.classList.add('ring-2', 'ring-primary', 'ring-offset-2');
        }
    });
}

async function fetchTrolleyData() {
    const container = document.getElementById('trolleyCardsContainer');

    if (container && container.querySelector('.animate-spin')) {
        // Already showing loading, skip
    } else if (container) {
        container.innerHTML = `
            <div class="col-span-full text-center py-12">
                <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto mb-4"></div>
                <p class="text-muted-foreground">Loading trolley data...</p>
            </div>
        `;
    }

    const maxRetries = 2;
    let lastError = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            // Use AbortController for timeout
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

            const response = await fetch('/api/trolley/info', {
                signal: controller.signal,
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`Server returned ${response.status}: ${response.statusText}`);
            }

            let result;
            try {
                result = await response.json();
            } catch (parseError) {
                throw new Error('Invalid response format from server');
            }

            if (!result.success) {
                throw new Error(result.message || 'Failed to fetch trolley info');
            }

            trolleyData = result.data || [];
            filterAndRender();
            return; // Success - exit the function

        } catch (error) {
            console.error(`Error fetching trolley data (attempt ${attempt + 1}):`, error);
            lastError = error;

            // Retry for network or timeout errors
            if (error instanceof TypeError || error.name === 'AbortError') {
                if (attempt < maxRetries) {
                    console.log(`Retrying... attempt ${attempt + 2} of ${maxRetries + 1}`);
                    await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1))); // Exponential backoff
                    continue;
                }
            }

            // If we've exhausted retries or it's a non-retryable error
            let errorMsg = 'System error while fetching trolley info';
            if (error.name === 'AbortError') {
                errorMsg = 'Request timeout - server is not responding. Please try again.';
            } else if (error instanceof TypeError) {
                errorMsg = 'Network error - unable to reach server. Please check your connection.';
            } else {
                errorMsg = error.message || 'Failed to load trolley data';
            }

            const container = document.getElementById('trolleyCardsContainer');
            if (container) {
                container.innerHTML = `<div class="col-span-full text-center py-8 text-red-500">${errorMsg}</div>`;
            }
            showToast('Error', errorMsg, 'error');
            return; // Exit after showing error
        }
    }

    // Final fallback if all retries failed
    if (lastError) {
        const container = document.getElementById('trolleyCardsContainer');
        if (container) {
            container.innerHTML = `<div class="col-span-full text-center py-8 text-red-500">Failed to load trolley data after multiple attempts.</div>`;
        }
        showToast('Error', 'Failed to load trolley data after multiple attempts.', 'error');
    }
}

function getFilteredData() {
    const searchInput = document.getElementById('searchInput');
    const searchTerm = (searchInput?.value || '').toLowerCase().trim();

    let data = [...trolleyData];

    if (viewMode === 'in_process') {
        data = data.filter(t => (t.status || '').toLowerCase() === 'in process');
    } else if (viewMode === 'free') {
        data = data.filter(t => (t.status || '').toLowerCase() === 'free');
    }

    if (searchTerm) {
        data = data.filter(t => {
            // Safe string conversion for all fields
            const trolleyId = (t.trolley_id || '').toLowerCase();
            const status = (t.status || '').toLowerCase();
            const lastProcess = (t.last_completed_process_name || '').toLowerCase();
            const lastActivity = (t.last_activity || '').toLowerCase();
            const completedProcesses = String(t.completed_processes || '');

            return trolleyId.includes(searchTerm) ||
                   status.includes(searchTerm) ||
                   lastProcess.includes(searchTerm) ||
                   lastActivity.includes(searchTerm) ||
                   completedProcesses.includes(searchTerm);
        });
    }

    return data;
}

function filterAndRender() {
    filteredData = getFilteredData();
    sortData();
    updateStats();
    renderCards();
}

function sortData() {
    filteredData.sort((a, b) => {
        const valA = a[sortColumn] ?? '';
        const valB = b[sortColumn] ?? '';

        if (typeof valA === 'number' || typeof valB === 'number') {
            const numA = Number(valA) || 0;
            const numB = Number(valB) || 0;
            return sortDirection === 'asc' ? numA - numB : numB - numA;
        }

        if (sortDirection === 'asc') return valA > valB ? 1 : -1;
        return valA < valB ? 1 : -1;
    });
}

function handleSearch() {
    filterAndRender();
}

function getStatusBadge(status) {
    const s = (status || '').toLowerCase();

    if (s === 'free') return '<span class="badge badge-success">Free</span>';
    if (s === 'in process') return '<span class="badge badge-warning">In Process</span>';

    return `<span class="badge badge-secondary">${status || '-'}</span>`;
}

function getStatusColor(status) {
    const s = (status || '').toLowerCase();

    if (s === 'free') return 'bg-green-500/10 text-green-600 border-green-500/20';
    if (s === 'in process') return 'bg-yellow-500/10 text-yellow-600 border-yellow-500/20';

    return 'bg-muted/10 text-muted-foreground border-border';
}

function updateStats() {
    const totalTrolleys = document.getElementById('totalTrolleys');
    const inProcessCount = document.getElementById('inProcessCount');
    const freeCount = document.getElementById('freeCount');

    if (totalTrolleys) totalTrolleys.textContent = trolleyData.length;
    if (inProcessCount) inProcessCount.textContent = trolleyData.filter(t => t.status === 'In Process').length;
    if (freeCount) freeCount.textContent = trolleyData.filter(t => t.status === 'Free').length;
}

function renderCards() {
    const container = document.getElementById('trolleyCardsContainer');
    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    const pageInfo = document.getElementById('pageInfo');

    if (!container) return;

    const totalPages = Math.ceil(filteredData.length / itemsPerPage);
    if (totalPages === 0) currentPage = 1;
    else if (currentPage > totalPages) currentPage = totalPages;

    // Update pagination buttons
    if (prevPageBtn) prevPageBtn.disabled = currentPage <= 1;
    if (nextPageBtn) nextPageBtn.disabled = currentPage >= totalPages;
    if (pageInfo) pageInfo.textContent = `Page ${currentPage} of ${Math.max(1, totalPages)}`;

    if (!filteredData || filteredData.length === 0) {
        container.innerHTML = `
            <div class="col-span-full text-center py-12">
                <svg class="w-16 h-16 mx-auto mb-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                </svg>
                <p class="text-lg font-semibold text-foreground mb-1">No Trolleys Found</p>
                <p class="text-muted-foreground">Trolleys will appear here after they are scanned.</p>
            </div>
        `;
        return;
    }

    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const pageData = filteredData.slice(startIndex, endIndex);

    container.innerHTML = pageData.map(t => {
        const lastActivity = t.last_activity || '-';
        const completed = t.completed_processes ?? 0;
        const lastProcessName = t.last_completed_process_name || 'N/A';
        const statusColor = getStatusColor(t.status);
        const trolleyId = t.trolley_id || '';
        const isEmpty = t.isEmpty || false;
        const emptyText = isEmpty ? 'YES' : 'NO';
        const emptyColor = isEmpty ? 'text-red-600 bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800' : 'text-green-600 bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800';

        return `
            <div class="bg-card border border-border rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow duration-200 cursor-pointer" onclick="viewBarcodeDetails('${trolleyId}')">
                <div class="flex items-start justify-between mb-3">
                    <div class="flex-1">
                        <h3 class="font-bold text-lg text-foreground">${trolleyId || '-'}</h3>
                        <span class="inline-block mt-1 px-2 py-0.5 text-xs font-medium rounded ${statusColor}">
                            ${t.status || '-'}
                        </span>
                    </div>
                    <svg class="w-5 h-5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path>
                    </svg>
                </div>
                
                <div class="space-y-2 text-sm">
                    <div class="flex justify-between items-center">
                        <span class="text-muted-foreground">Last Activity:</span>
                        <span class="text-foreground font-medium">${lastActivity}</span>
                    </div>
                    <div class="flex justify-between items-center">
                        <span class="text-muted-foreground">Last Process:</span>
                        <span class="text-foreground font-medium text-right ml-2" title="${lastProcessName}">${lastProcessName}</span>
                    </div>
                    <div class="flex justify-between items-center">
                        <span class="text-muted-foreground">Total Completed:</span>
                        <span class="text-primary font-bold">${completed}</span>
                    </div>
                    <div class="flex justify-between items-center">
                        <span class="text-muted-foreground">Empty:</span>
                        <span class="px-2 py-0.5 text-xs font-semibold rounded border ${emptyColor}">${emptyText}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

window.sortTable = function(column) {
    if (sortColumn === column) {
        sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
        sortColumn = column;
        sortDirection = 'asc';
    }

    sortData();
    currentPage = 1;
    renderCards();
};

// Navigate to barcode info page with specific barcode
window.viewBarcodeDetails = function(barcode) {
    if (barcode) {
        window.location.href = `barcode.html?barcode=${encodeURIComponent(barcode)}`;
    }
};

function showToast(title, message, type = 'info') {
    const toast = document.getElementById('toast');
    const toastTitle = document.getElementById('toastTitle');
    const toastMessage = document.getElementById('toastMessage');
    const toastIcon = document.getElementById('toastIcon');

    if (!toast || !toastTitle || !toastMessage || !toastIcon) return;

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
        setTimeout(() => {
            toast.classList.add('hidden');
        }, 300);
    }, 3000);
}