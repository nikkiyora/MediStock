/* ==========================================================================
   MediStock - Medicine Management Controller
   File: frontend/js/medicines.js
   Purpose: Full CRUD operations (list, search/filter, create, view, edit,
            and admin-only delete) connected to the Flask REST API.
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    const {
        requireAuth,
        initAppShell,
        isAdmin,
        apiFetch,
        escapeHtml,
        formatDate,
        formatDateTime,
        formatCurrency,
        showToast,
        refreshAlertBadge,
        renderExpiryBadge,
        renderStockBadge,
    } = window.MediStock;

    if (!requireAuth()) return;
    initAppShell();

    // State
    let allMedicines = [];
    let deleteTargetId = null;

    // Elements
    const pageAlert = document.getElementById('pageAlert');
    const tableBody = document.getElementById('medicinesTableBody');
    const searchInput = document.getElementById('searchInput');
    const categoryFilter = document.getElementById('categoryFilter');
    const statusFilter = document.getElementById('statusFilter');

    // Add / Edit modal
    const medicineModal = document.getElementById('medicineModal');
    const medicineModalTitle = document.getElementById('medicineModalTitle');
    const medicineForm = document.getElementById('medicineForm');
    const modalFormAlert = document.getElementById('modalFormAlert');
    const saveMedicineBtn = document.getElementById('saveMedicineBtn');

    // View modal
    const viewModal = document.getElementById('viewMedicineModal');
    const viewContent = document.getElementById('viewMedicineContent');

    // Delete modal
    const deleteModal = document.getElementById('deleteModal');
    const deleteMedName = document.getElementById('deleteMedName');
    const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');

    function showPageAlert(msg) {
        pageAlert.textContent = msg;
        pageAlert.classList.remove('hidden');
    }

    function clearPageAlert() {
        pageAlert.classList.add('hidden');
    }

    function showModalError(msg) {
        modalFormAlert.textContent = msg;
        modalFormAlert.classList.remove('hidden');
    }

    function clearModalError() {
        modalFormAlert.classList.add('hidden');
    }

    /* ---------- Load & Render Medicines ---------- */
    async function loadMedicines() {
        clearPageAlert();
        const params = new URLSearchParams();
        const search = searchInput.value.trim();
        const category = categoryFilter.value;
        const status = statusFilter.value;

        if (search) params.set('search', search);
        if (category) params.set('category', category);
        if (status) params.set('status', status);

        const query = params.toString() ? `?${params.toString()}` : '';

        try {
            const data = await apiFetch(`/medicines${query}`);
            allMedicines = Array.isArray(data.medicines) ? data.medicines : [];
            renderTable(allMedicines);
        } catch (err) {
            showPageAlert(err.message);
            tableBody.innerHTML = `
                <tr>
                    <td colspan="9" class="text-center text-muted" style="padding: 28px;">
                        Unable to load medicines.
                    </td>
                </tr>`;
        }
    }

    function renderTable(medicines) {
        if (medicines.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="9">
                        <div class="empty-state">
                            <strong>No medicines found</strong>
                            <span>Try clearing filters or click "+ Add New Medicine".</span>
                        </div>
                    </td>
                </tr>`;
            return;
        }

        const adminUser = isAdmin();
        tableBody.innerHTML = medicines.map((med) => `
            <tr>
                <td><span class="badge badge-neutral">${escapeHtml(med.medicine_id)}</span></td>
                <td>
                    <strong>${escapeHtml(med.name)}</strong>
                    <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(med.manufacturer)}</div>
                </td>
                <td>${escapeHtml(med.category)}</td>
                <td>${escapeHtml(med.batch_number)}</td>
                <td><strong>${Number(med.quantity)}</strong> <span class="text-muted" style="font-size:0.78rem;">(min ${Number(med.min_stock_level)})</span></td>
                <td>${formatCurrency(med.price)}</td>
                <td>${formatDate(med.expiry_date)}</td>
                <td>
                    <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-start;">
                        ${renderStockBadge(med.quantity, med.min_stock_level)}
                        ${med.expiry_status !== 'valid' ? renderExpiryBadge(med.expiry_status, med.days_to_expiry) : ''}
                    </div>
                </td>
                <td>
                    <div class="table-actions">
                        <button type="button" class="icon-btn" title="View Details" data-action="view" data-id="${escapeHtml(med.medicine_id)}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                        </button>
                        <button type="button" class="icon-btn" title="Edit Medicine" data-action="edit" data-id="${escapeHtml(med.medicine_id)}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                        </button>
                        ${adminUser ? `
                            <button type="button" class="icon-btn danger" title="Delete Medicine" data-action="delete" data-id="${escapeHtml(med.medicine_id)}">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>
                            </button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `).join('');
    }

    /* ---------- Modal Helpers ---------- */
    function openAddModal() {
        medicineForm.reset();
        document.getElementById('medRecordId').value = '';
        medicineModalTitle.textContent = 'Add New Medicine';
        saveMedicineBtn.textContent = 'Save Medicine';
        clearModalError();
        medicineModal.classList.remove('hidden');
    }

    function openEditModal(med) {
        document.getElementById('medRecordId').value = med.medicine_id;
        document.getElementById('medName').value = med.name || '';
        document.getElementById('medCategory').value = med.category || '';
        document.getElementById('medManufacturer').value = med.manufacturer || '';
        document.getElementById('medBatch').value = med.batch_number || '';
        document.getElementById('medMfgDate').value = (med.manufacturing_date || '').slice(0, 10);
        document.getElementById('medExpDate').value = (med.expiry_date || '').slice(0, 10);
        document.getElementById('medQuantity').value = med.quantity;
        document.getElementById('medMinStock').value = med.min_stock_level;
        document.getElementById('medPrice').value = med.price;
        document.getElementById('medSupplier').value = med.supplier || '';

        medicineModalTitle.textContent = `Edit Medicine (${med.medicine_id})`;
        saveMedicineBtn.textContent = 'Update Medicine';
        clearModalError();
        medicineModal.classList.remove('hidden');
    }

    function openViewModal(med) {
        viewContent.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:20px; flex-wrap:wrap;">
                <div>
                    <span class="badge badge-neutral">${escapeHtml(med.medicine_id)}</span>
                    <h4 style="font-size:1.3rem; color:var(--navy); margin-top:8px;">${escapeHtml(med.name)}</h4>
                    <p class="text-muted">${escapeHtml(med.category)} &bull; ${escapeHtml(med.manufacturer)}</p>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    ${renderStockBadge(med.quantity, med.min_stock_level)}
                    ${renderExpiryBadge(med.expiry_status, med.days_to_expiry)}
                </div>
            </div>

            <div class="form-grid" style="background:var(--surface-muted); border:1px solid var(--border); border-radius:var(--radius-md); padding:18px;">
                <div><small class="text-muted">Batch Number</small><div><strong>${escapeHtml(med.batch_number)}</strong></div></div>
                <div><small class="text-muted">Supplier</small><div><strong>${escapeHtml(med.supplier)}</strong></div></div>
                <div><small class="text-muted">Manufacturing Date</small><div><strong>${formatDate(med.manufacturing_date)}</strong></div></div>
                <div><small class="text-muted">Expiry Date</small><div><strong>${formatDate(med.expiry_date)}</strong></div></div>
                <div><small class="text-muted">Available Quantity</small><div><strong>${Number(med.quantity)} units</strong></div></div>
                <div><small class="text-muted">Minimum Stock Level</small><div><strong>${Number(med.min_stock_level)} units</strong></div></div>
                <div><small class="text-muted">Unit Price</small><div><strong>${formatCurrency(med.price)}</strong></div></div>
                <div><small class="text-muted">Date Added</small><div><strong>${formatDateTime(med.date_added)}</strong></div></div>
            </div>
        `;
        viewModal.classList.remove('hidden');
    }

    function openDeleteModal(med) {
        deleteTargetId = med.medicine_id;
        deleteMedName.textContent = `${med.name} (${med.batch_number})`;
        deleteModal.classList.remove('hidden');
    }

    /* ---------- Save (Create / Update) ---------- */
    medicineForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearModalError();

        const recordId = document.getElementById('medRecordId').value;
        const payload = {
            name: document.getElementById('medName').value.trim(),
            category: document.getElementById('medCategory').value,
            manufacturer: document.getElementById('medManufacturer').value.trim(),
            batch_number: document.getElementById('medBatch').value.trim(),
            manufacturing_date: document.getElementById('medMfgDate').value,
            expiry_date: document.getElementById('medExpDate').value,
            quantity: Number(document.getElementById('medQuantity').value),
            min_stock_level: Number(document.getElementById('medMinStock').value),
            price: Number(document.getElementById('medPrice').value),
            supplier: document.getElementById('medSupplier').value.trim(),
        };

        if (!payload.name || !payload.category || !payload.manufacturer || !payload.batch_number || !payload.supplier) {
            showModalError('Please fill in all required medicine fields.');
            return;
        }
        if (!payload.manufacturing_date || !payload.expiry_date) {
            showModalError('Please provide both manufacturing and expiry dates.');
            return;
        }
        if (payload.expiry_date <= payload.manufacturing_date) {
            showModalError('Expiry date must be after the manufacturing date.');
            return;
        }
        if (Number.isNaN(payload.quantity) || payload.quantity < 0 || Number.isNaN(payload.min_stock_level) || payload.min_stock_level < 0) {
            showModalError('Quantity and minimum stock level must be 0 or greater.');
            return;
        }
        if (Number.isNaN(payload.price) || payload.price < 0) {
            showModalError('Unit price must be a valid non-negative number.');
            return;
        }

        saveMedicineBtn.disabled = true;
        saveMedicineBtn.textContent = recordId ? 'Updating...' : 'Saving...';

        try {
            if (recordId) {
                await apiFetch(`/medicines/${encodeURIComponent(recordId)}`, {
                    method: 'PUT',
                    body: JSON.stringify(payload),
                });
                showToast('Medicine updated successfully.');
            } else {
                await apiFetch('/medicines', {
                    method: 'POST',
                    body: JSON.stringify(payload),
                });
                showToast('Medicine added successfully.');
            }

            medicineModal.classList.add('hidden');
            await loadMedicines();
            refreshAlertBadge();
        } catch (err) {
            showModalError(err.message);
        } finally {
            saveMedicineBtn.disabled = false;
            saveMedicineBtn.textContent = recordId ? 'Update Medicine' : 'Save Medicine';
        }
    });

    /* ---------- Confirm Delete ---------- */
    confirmDeleteBtn.addEventListener('click', async () => {
        if (!deleteTargetId) return;
        confirmDeleteBtn.disabled = true;
        confirmDeleteBtn.textContent = 'Deleting...';

        try {
            await apiFetch(`/medicines/${encodeURIComponent(deleteTargetId)}`, {
                method: 'DELETE',
            });
            showToast('Medicine deleted.', 'warning');
            deleteModal.classList.add('hidden');
            deleteTargetId = null;
            await loadMedicines();
            refreshAlertBadge();
        } catch (err) {
            showPageAlert(err.message);
            deleteModal.classList.add('hidden');
        } finally {
            confirmDeleteBtn.disabled = false;
            confirmDeleteBtn.textContent = 'Delete';
        }
    });

    /* ---------- Table Action Delegation ---------- */
    tableBody.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const id = btn.getAttribute('data-id');
        const med = allMedicines.find((m) => m.medicine_id === id);
        if (!med) return;

        if (action === 'view') openViewModal(med);
        if (action === 'edit') openEditModal(med);
        if (action === 'delete') openDeleteModal(med);
    });

    /* ---------- Event Wiring ---------- */
    document.getElementById('openAddModalBtn').addEventListener('click', openAddModal);
    document.getElementById('closeMedicineModal').addEventListener('click', () => medicineModal.classList.add('hidden'));
    document.getElementById('cancelMedicineModal').addEventListener('click', () => medicineModal.classList.add('hidden'));
    document.getElementById('closeViewModal').addEventListener('click', () => viewModal.classList.add('hidden'));
    document.getElementById('doneViewModal').addEventListener('click', () => viewModal.classList.add('hidden'));
    document.getElementById('closeDeleteModal').addEventListener('click', () => deleteModal.classList.add('hidden'));
    document.getElementById('cancelDeleteBtn').addEventListener('click', () => deleteModal.classList.add('hidden'));

    // Search debounce
    let searchTimer;
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(loadMedicines, 250);
    });
    categoryFilter.addEventListener('change', loadMedicines);
    statusFilter.addEventListener('change', loadMedicines);

    // Support direct ?action=add from Dashboard
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add') {
        openAddModal();
    }

    loadMedicines();
});
