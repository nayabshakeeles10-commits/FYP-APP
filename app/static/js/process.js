// Global variables
let activeTab = 'input'; // 'input' or 'output'
let processBarcode = '';
let processScanned = false;
let connectedTrolleys = []; // Array of {barcode: string, type: 'input'|'output'}
const MAX_TROLLEYS = 4;

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// DOM Elements
const inputTabBtn = document.getElementById('inputTabBtn');
const outputTabBtn = document.getElementById('outputTabBtn');
const sectionTitle = document.getElementById('sectionTitle');
const sectionDesc = document.getElementById('sectionDesc');
const processBarcodeLabel = document.getElementById('processBarcodeLabel');
const multiTrolleyTitle = document.getElementById('multiTrolleyTitle');
const scanProcessBtn = document.getElementById('scanProcessBtn');
const connectBtn = document.getElementById('connectBtn');
const resetConnectivityBtn = document.getElementById('resetConnectivityBtn');
const processBarcodeDisplay = document.getElementById('processBarcodeDisplay');
const processBarcodeText = document.getElementById('processBarcodeText');
const multiTrolleySection = document.getElementById('multiTrolleySection');
const addTrolleyBtn = document.getElementById('addTrolleyBtn');
const trolleyList = document.getElementById('trolleyList');
const connectionStatus = document.getElementById('connectionStatus');
const statusIcon = document.getElementById('statusIcon');
const statusTitle = document.getElementById('statusTitle');
const statusMessage = document.getElementById('statusMessage');

// Initialize
document.addEventListener('DOMContentLoaded', function() {
    setupEventListeners();
    // Initialize tab state
    switchTab('input');
});

// Setup Event Listeners
function setupEventListeners() {
    scanProcessBtn.addEventListener('click', handleScanProcess);
    addTrolleyBtn.addEventListener('click', handleAddTrolley);
    connectBtn.addEventListener('click', handleConnect);
    resetConnectivityBtn.addEventListener('click', handleReset);

    // Tab switching is handled by global switchTab function called from HTML
}

// Global Tab Switching
window.switchTab = function(tab) {
    if (processScanned || connectedTrolleys.length > 0) {
        if (!confirm('Switching tabs will clear current scanned data. Continue?')) {
            return;
        }
    }

    activeTab = tab;
    handleReset(false); // Reset without confirmation since confirmed above

    // Update UI active states
    if (tab === 'input') {
        inputTabBtn.classList.add('border-primary', 'text-primary');
        inputTabBtn.classList.remove('border-transparent', 'text-muted-foreground');
        outputTabBtn.classList.remove('border-primary', 'text-primary');
        outputTabBtn.classList.add('border-transparent', 'text-muted-foreground');

        sectionTitle.textContent = 'Process Input Connectivity';
        sectionDesc.textContent = 'Connect trolley input to process input barcode.';
        processBarcodeLabel.textContent = 'Process Input Barcode (PR-xx-in)';
        multiTrolleyTitle.textContent = 'Add Trolleys to Input (Max 4)';
    } else {
        outputTabBtn.classList.add('border-primary', 'text-primary');
        outputTabBtn.classList.remove('border-transparent', 'text-muted-foreground');
        inputTabBtn.classList.remove('border-primary', 'text-primary');
        inputTabBtn.classList.add('border-transparent', 'text-muted-foreground');

        sectionTitle.textContent = 'Process Output Transfer';
        sectionDesc.textContent = 'Transfer mirrored process output data to new trolley.';
        processBarcodeLabel.textContent = 'Process Output Barcode (PR-xx-out)';
        multiTrolleyTitle.textContent = 'Add Trolleys to Receive Output (Max 4)';
    }

    updateConnectButton();
};

// Handle Scan Process Barcode
async function handleScanProcess() {
    const promptText = activeTab === 'input'
        ? 'Scan or enter process INPUT barcode (PR-xx-in):'
        : 'Scan or enter process OUTPUT barcode (PR-xx-out):';

    const barcode = prompt(promptText);

    if (barcode && barcode.trim() !== '') {
        const cleanedBarcode = barcode.trim();

        try {
            // Use AbortController for timeout
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

            const response = await fetch(`/api/process/check/${encodeURIComponent(cleanedBarcode)}`, {
                signal: controller.signal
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

            if (!result.success || !result.exists) {
                showToast('Error', 'Process barcode not found in database.', 'error');
                return;
            }

            const processType = result.processType; // 'input' or 'output'

            // Validate process type against active tab
            if (activeTab === 'input' && processType !== 'input') {
                showToast('Error', 'Invalid barcode. Please scan an INPUT barcode in this tab.', 'error');
                return;
            }
            if (activeTab === 'output' && processType !== 'output') {
                showToast('Error', 'Invalid barcode. Please scan an OUTPUT barcode in this tab.', 'error');
                return;
            }

            processBarcode = cleanedBarcode;
            processScanned = true;

            // Show process type and barcode
            scanProcessBtn.innerHTML = `
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                </svg>
                ${processType.toUpperCase()} Barcode Scanned: ${processBarcode}
            `;
            scanProcessBtn.classList.add('bg-green-600', 'hover:bg-green-700');
            scanProcessBtn.classList.remove('bg-primary', 'hover:bg-primary/90');

            processBarcodeDisplay.classList.remove('hidden');
            processBarcodeText.textContent = `${processBarcode} (${processType === 'input' ? 'Input' : 'Output'})`;

            // Show the multi-trolley section
            multiTrolleySection.classList.remove('hidden');

            connectedTrolleys = [];
            updateTrolleyDisplay();
            updateConnectButton();

            showToast('Success', `${processType.toUpperCase()} barcode ${processBarcode} scanned successfully.`, 'success');
        } catch (error) {
            console.error('Error checking process:', error);

            let errorMsg = 'Failed to verify process barcode';
            if (error.name === 'AbortError') {
                errorMsg = 'Request timeout - server is not responding';
            } else if (error instanceof TypeError) {
                errorMsg = 'Network error - unable to reach server';
            } else {
                errorMsg = error.message || 'Failed to verify process barcode';
            }

            showToast('Error', errorMsg, 'error');
        }
    } else {
        showToast('Error', 'Please scan or enter a valid process barcode.', 'error');
    }
}

// Handle Add Trolley
function handleAddTrolley() {
    if (connectedTrolleys.length >= MAX_TROLLEYS) {
        showToast('Info', 'Maximum of 4 trolleys reached for this process.', 'info');
        return;
    }

    const barcode = prompt('Scan or enter trolley barcode:');
    if (barcode && barcode.trim() !== '') {
        const cleanedBarcode = barcode.trim();

        // Prevent duplicate barcodes in current list
        if (connectedTrolleys.some(t => t.barcode === cleanedBarcode)) {
            showToast('Error', 'This trolley is already added.', 'error');
            return;
        }

        connectedTrolleys.push({
            barcode: cleanedBarcode,
            timestamp: new Date().toLocaleString(),
            lotNumber: '',
            totalLength: ''
        });

        updateTrolleyDisplay();
        updateConnectButton();

        showToast('Success', `Trolley ${cleanedBarcode} added.`, 'success');
    }
}

// Update Trolley Display
function updateTrolleyDisplay() {
    trolleyList.innerHTML = '';

    connectedTrolleys.forEach((t, index) => {
        const card = document.createElement('div');
        card.className = 'p-4 bg-secondary border border-border rounded-lg flex flex-col gap-2 relative';

        const badgeClass = activeTab === 'input' ? 'badge-info' : 'badge-warning';
        const badgeText = activeTab === 'input' ? 'Input: Unfolding' : 'Output: Folding';

        card.innerHTML = `
            <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-muted-foreground">Trolley #${index + 1}</span>
                <button type="button" class="text-red-500 hover:text-red-700 p-1" onclick="removeTrolley(${index})">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                    </svg>
                </button>
            </div>
            <p class="font-bold text-foreground text-lg">${t.barcode}</p>
            <p class="text-xs text-muted-foreground">Scan Time: ${t.timestamp}</p>
            <div class="flex items-center gap-2 mt-1">
                <span class="badge ${badgeClass} text-[10px]">
                    ${badgeText}
                </span>
            </div>
            ${activeTab === 'output' ? `
                <div class="mt-3 grid grid-cols-1 gap-3 pt-3 border-t border-border">
                    <div>
                        <label class="block text-xs font-semibold text-muted-foreground mb-1">Lot Number</label>
                        <input
                            type="text"
                            class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                            placeholder="Enter the Lot Number"
                            value="${escapeHtml(t.lotNumber)}"
                            oninput="updateTrolleyField(${index}, 'lotNumber', this.value)"
                        >
                    </div>
                    <div>
                        <label class="block text-xs font-semibold text-muted-foreground mb-1">Total Length</label>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                            placeholder="Enter total length"
                            value="${escapeHtml(t.totalLength)}"
                            oninput="updateTrolleyField(${index}, 'totalLength', this.value)"
                        >
                    </div>
                </div>
            ` : ''}
        `;
        trolleyList.appendChild(card);
    });

    // Disable Add button if limit reached
    addTrolleyBtn.disabled = connectedTrolleys.length >= MAX_TROLLEYS;
}

// Global function to remove trolley
window.removeTrolley = function(index) {
    connectedTrolleys.splice(index, 1);
    updateTrolleyDisplay();
    updateConnectButton();
};

window.updateTrolleyField = function(index, field, value) {
    if (!connectedTrolleys[index]) return;
    connectedTrolleys[index][field] = value;
};

// Update Connect Button State
async function updateConnectButton() {
    if (processScanned && connectedTrolleys.length > 0) {
        connectBtn.disabled = false;
        connectBtn.classList.remove('opacity-50', 'cursor-not-allowed');

        if (activeTab === 'input') {
            connectBtn.innerHTML = `
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"></path>
                </svg>
                Connect ${connectedTrolleys.length} Trolleys (Input Connectivity)
            `;
        } else {
            connectBtn.innerHTML = `
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"></path>
                </svg>
                Transfer to ${connectedTrolleys.length} Trolleys (Output Transfer)
            `;
        }
    } else {
        connectBtn.disabled = true;
        connectBtn.classList.add('opacity-50', 'cursor-not-allowed');
        const defaultText = activeTab === 'input' ? 'Connect Trolleys to Input' : 'Transfer Process to Trolleys';
        connectBtn.innerHTML = `
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"></path>
            </svg>
            ${defaultText}
        `;
    }
}

// Handle Connect
async function handleConnect() {
    if (!processScanned || connectedTrolleys.length === 0) {
        showToast('Error', 'Please scan process and add at least one trolley.', 'error');
        return;
    }

    try {
        // Use AbortController for timeout on check request
        const checkController = new AbortController();
        const checkTimeoutId = setTimeout(() => checkController.abort(), 30000);

        const checkResponse = await fetch(`/api/process/check/${encodeURIComponent(processBarcode)}`, {
            signal: checkController.signal
        });

        clearTimeout(checkTimeoutId);

        if (!checkResponse.ok) {
            throw new Error(`Server returned ${checkResponse.status}: ${checkResponse.statusText}`);
        }

        const checkResult = await checkResponse.json();
        const processType = checkResult.processType;

        let successCount = 0;
        let errors = [];

        // Connect each trolley one by one
        for (const trolley of connectedTrolleys) {
            let endpoint;
            let connectionData;

            if (processType === 'input') {
                endpoint = '/api/process/input';
                connectionData = {
                    trolleyBarcode: trolley.barcode,
                    processBarcode: processBarcode,
                    processName: 'Unknown Process',
                    timestamp: new Date().toISOString(),
                    isMulti: true // Inform backend this is part of multi-trolley (optional)
                };
            } else {
                const trimmedTotalLength = (trolley.totalLength || '').trim();
                const trimmedLotNumber = (trolley.lotNumber || '').trim();
                if (trimmedTotalLength !== '' && !/^\d+(\.\d+)?$/.test(trimmedTotalLength)) {
                    errors.push(`${trolley.barcode}: Total Length must be a valid number`);
                    continue;
                }

                endpoint = '/api/process/output';
                connectionData = {
                    outputBarcode: processBarcode,
                    trolleyBarcode: trolley.barcode,
                    timestamp: new Date().toISOString(),
                    isMulti: true
                };

                if (trimmedLotNumber !== '') {
                    connectionData.lotNumber = trimmedLotNumber;
                }
                if (trimmedTotalLength !== '') {
                    connectionData.totalLength = trimmedTotalLength;
                }
            }

            try {
                // Use AbortController for timeout on each connection request
                const connController = new AbortController();
                const connTimeoutId = setTimeout(() => connController.abort(), 30000);

                const response = await fetch(endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(connectionData),
                    signal: connController.signal
                });

                clearTimeout(connTimeoutId);

                let result;
                try {
                    result = await response.json();
                } catch (parseError) {
                    throw new Error(`Server returned ${response.status} with an invalid response`);
                }

                if (response.ok && result.success) {
                    successCount++;
                } else {
                    errors.push(`${trolley.barcode}: ${result.message || `Server error: ${response.status}`}`);
                }
            } catch (connError) {
                console.error(`Connection error for ${trolley.barcode}:`, connError);
                let errorMsg = connError.name === 'AbortError' ? 'Request timeout' : connError.message || 'Connection failed';
                errors.push(`${trolley.barcode}: ${errorMsg}`);
            }
        }

        if (successCount === connectedTrolleys.length) {
            const successMsg = processType === 'input'
                ? `All ${successCount} trolleys connected for Unfolding.`
                : `All ${successCount} trolleys transferred for Folding.`;
            showConnectionStatus('success', 'Operation Successful', successMsg);
            showToast('Success', successMsg, 'success');
            setTimeout(handleReset, 3000);
        } else {
            showConnectionStatus('error', 'Operation Partial Success',
                `Processed ${successCount}/${connectedTrolleys.length}. Errors: ${errors.join(', ')}`);
            showToast('Warning', 'Some trolleys failed to connect.', 'error');
        }

    } catch (error) {
        console.error('Error:', error);
        showConnectionStatus('error', 'Operation Failed', error.message || 'System error.');
        showToast('Error', error.message || 'System error.', 'error');
    }
}

// Handle Reset
function handleReset(shouldConfirm = true) {
    if (shouldConfirm && (processScanned || connectedTrolleys.length > 0)) {
        if (!confirm('Are you sure you want to reset? This will clear all scanned data.')) {
            return;
        }
    }

    processBarcode = '';
    processScanned = false;
    connectedTrolleys = [];

    scanProcessBtn.innerHTML = `
        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h4v16H3V4zm6 0h2v16H9V4zm4 0h4v16h-4V4zm6 0h2v16h-2V4z"></path>
        </svg>
        Scan Process Barcode
    `;
    scanProcessBtn.classList.remove('bg-green-600', 'hover:bg-green-700');
    scanProcessBtn.classList.add('bg-primary', 'hover:bg-primary/90');
    processBarcodeDisplay.classList.add('hidden');

    multiTrolleySection.classList.add('hidden');
    trolleyList.innerHTML = '';

    connectionStatus.classList.add('hidden');
    updateConnectButton();

    if (shouldConfirm) showToast('Reset', 'Cleared all data.', 'info');
}

// Show Connection Status
function showConnectionStatus(type, title, message) {
    connectionStatus.classList.remove('hidden');
    
    if (type === 'success') {
        connectionStatus.classList.remove('border-red-500', 'bg-red-50', 'dark:bg-red-950');
        connectionStatus.classList.add('border-green-500', 'bg-green-50', 'dark:bg-green-950');
        statusIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        statusIcon.classList.remove('text-red-500');
        statusIcon.classList.add('text-green-500');
        statusTitle.classList.remove('text-red-900', 'dark:text-red-100');
        statusTitle.classList.add('text-green-900', 'dark:text-green-100');
        statusMessage.classList.remove('text-red-800', 'dark:text-red-200');
        statusMessage.classList.add('text-green-800', 'dark:text-green-200');
    } else if (type === 'error') {
        connectionStatus.classList.remove('border-green-500', 'bg-green-50', 'dark:bg-green-950');
        connectionStatus.classList.add('border-red-500', 'bg-red-50', 'dark:bg-red-950');
        statusIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        statusIcon.classList.remove('text-green-500');
        statusIcon.classList.add('text-red-500');
        statusTitle.classList.remove('text-green-900', 'dark:text-green-100');
        statusTitle.classList.add('text-red-900', 'dark:text-red-100');
        statusMessage.classList.remove('text-green-800', 'dark:text-green-200');
        statusMessage.classList.add('text-red-800', 'dark:text-red-200');
    }
    
    statusTitle.textContent = title;
    statusMessage.textContent = message;
}

// Toast Notification
function showToast(title, message, type = 'info') {
    const toast = document.getElementById('toast');
    const toastTitle = document.getElementById('toastTitle');
    const toastMessage = document.getElementById('toastMessage');
    const toastIcon = document.getElementById('toastIcon');
    
    toastTitle.textContent = title;
    toastMessage.textContent = message;
    
    // Set icon based on type
    if (type === 'success') {
        toastIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        toastIcon.classList.add('text-green-500');
    } else if (type === 'error') {
        toastIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        toastIcon.classList.add('text-red-500');
    } else {
        toastIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
        toastIcon.classList.add('text-blue-500');
    }
    
    toast.classList.remove('hidden');
    toast.classList.add('show');
    
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.classList.add('hidden');
            toastIcon.className = 'w-6 h-6';
        }, 300);
    }, 3000);
}
