/* ==========================================================================
   MediStock - Stock Management Controller
   File: frontend/js/stock.js
   Purpose: Displays current stock levels, submits Stock-In / Stock-Out updates,
            and shows the stock transactions audit table.
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    const {
        requireAuth,
        initAppShell,
        apiFetch,
        escapeHtml,
        formatDateTime,
        showToast,
        refreshAlertBadge,
        renderStockBadge,
    } = window.MediStock;

    if (!requireAuth()) return;
    initAppShell();

    let medicinesList = [];

    const pageAlert = document.getElementById('stockPageAlert');
    const formAlert = document.getElementById('stockFormAlert');
    const levelsBody = document.getElementById('stockLevelsBody');
    const stockCountLabel = document.getElementById('stockCountLabel');
    const medicineSelect = document.getElementById('stockMedicineSelect');
    const selectedStockHint = document.getElementById('selectedStockHint');
    const stockForm = document.getElementById('stockUpdateForm');
    const submitBtn = document.getElementById('submitStockBtn');
    const transactionsBody = document.getElementById('transactionsBody');

    function showFormError(msg) {
        formAlert.textContent = msg;
        formAlert.classList.remove('hidden');
    }

    function clearFormError() {
        formAlert.classList.add('hidden');
    }

    function updateSelectedHint() {
        const id = medicineSelect.value;
        const med = medicinesList.find((m) => m.medicine_id === id);
        if (!med) {
            selectedStockHint.textContent = 'Select a medicine to view its current stock.';
            return;
        }
        selectedStockHint.textContent = `Current quantity: ${med.quantity} units (Minimum level: ${med.min_stock_level})`;
    }

    async function loadMedicines() {
        const data = await apiFetch('/medicines');
        medicinesList = Array.isArray(data.medicines) ? data.medicines : [];
        stockCountLabel.textContent = `${medicinesList.length} ${medicinesList.length === 1 ? 'item' : 'items'}`;

        // Populate select dropdown while preserving previous selection
        const currentVal = medicineSelect.value;
        medicineSelect.innerHTML = '<option value="">Select a medicine...</option>' +
            medicinesList.map((med) => `
                <option value="${escapeHtml(med.medicine_id)}">
                    ${escapeHtml(med.name)} (${escapeHtml(med.batch_number)}) — Qty: ${Number(med.quantity)}
                </option>
            `).join('');
        if (currentVal && medicinesList.some((m) => m.medicine_id === currentVal)) {
            medicineSelect.value = currentVal;
        }
        updateSelectedHint();

        if (medicinesList.length === 0) {
            levelsBody.innerHTML = `
                <tr>
                    <td colspan="6">
                        <div class="empty-state">
                            <strong>No medicines available</strong>
                            <span>Add medicines first on the Medicines page.</span>
                        </div>
                    </td>
                </tr>`;
            return;
        }

        levelsBody.innerHTML = medicinesList.map((med) => `
            <tr>
                <td>
                    <strong>${escapeHtml(med.name)}</strong>
                    <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(med.medicine_id)}</div>
                </td>
                <td>${escapeHtml(med.batch_number)}</td>
                <td><strong>${Number(med.quantity)}</strong></td>
                <td>${Number(med.min_stock_level)}</td>
                <td>${renderStockBadge(med.quantity, med.min_stock_level)}</td>
                <td>
                    <button type="button" class="btn btn-secondary btn-sm" data-select-med="${escapeHtml(med.medicine_id)}">
                        Select
                    </button>
                </td>
            </tr>
        `).join('');
    }

    async function loadTransactions() {
        const data = await apiFetch('/stock/transactions');
        const list = Array.isArray(data.transactions) ? data.transactions : [];

        if (list.length === 0) {
            transactionsBody.innerHTML = `
                <tr>
                    <td colspan="7">
                        <div class="empty-state">
                            <strong>No transactions recorded yet</strong>
                            <span>Use the form above to perform a stock-in or stock-out update.</span>
                        </div>
                    </td>
                </tr>`;
            return;
        }

        transactionsBody.innerHTML = list.map((tx) => {
            const isIn = tx.transaction_type === 'stock_in';
            const badge = isIn
                ? '<span class="badge badge-success">+ Stock In</span>'
                : '<span class="badge badge-warning">- Stock Out</span>';
            return `
                <tr>
                    <td><span class="badge badge-neutral">${escapeHtml(tx.transaction_id)}</span></td>
                    <td>
                        <strong>${escapeHtml(tx.medicine_name || tx.medicine_id)}</strong>
                        <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(tx.medicine_id)}</div>
                    </td>
                    <td>${badge}</td>
                    <td><strong>${Number(tx.quantity)}</strong></td>
                    <td>${escapeHtml(tx.notes || '—')}</td>
                    <td>${escapeHtml(tx.user_name || tx.user_id)}</td>
                    <td>${formatDateTime(tx.date)}</td>
                </tr>
            `;
        }).join('');
    }

    async function refreshAll() {
        pageAlert.classList.add('hidden');
        try {
            await Promise.all([loadMedicines(), loadTransactions()]);
        } catch (err) {
            pageAlert.textContent = err.message;
            pageAlert.classList.remove('hidden');
        }
    }

    // Quick select button in table
    levelsBody.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-select-med]');
        if (!btn) return;
        medicineSelect.value = btn.getAttribute('data-select-med');
        updateSelectedHint();
        document.getElementById('stockQuantity').focus();
    });

    medicineSelect.addEventListener('change', updateSelectedHint);
    document.getElementById('refreshTransactionsBtn').addEventListener('click', refreshAll);

    // Submit Stock Update Form
    stockForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearFormError();

        const medicine_id = medicineSelect.value;
        const transaction_type = document.getElementById('transactionType').value;
        const quantity = Number(document.getElementById('stockQuantity').value);
        const notes = document.getElementById('stockNotes').value.trim();

        if (!medicine_id) {
            showFormError('Please select a medicine.');
            return;
        }
        if (!Number.isInteger(quantity) || quantity <= 0) {
            showFormError('Quantity must be a positive whole number.');
            return;
        }

        const med = medicinesList.find((m) => m.medicine_id === medicine_id);
        if (transaction_type === 'stock_out' && med && quantity > Number(med.quantity)) {
            showFormError(`Cannot dispatch ${quantity} units. Only ${med.quantity} units available.`);
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Updating...';

        try {
            await apiFetch('/stock/update', {
                method: 'POST',
                body: JSON.stringify({ medicine_id, transaction_type, quantity, notes }),
            });
            showToast('Stock updated successfully.');
            document.getElementById('stockQuantity').value = '';
            document.getElementById('stockNotes').value = '';
            await refreshAll();
            refreshAlertBadge();
        } catch (err) {
            showFormError(err.message);
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Update Stock';
        }
    });

    refreshAll();
});
