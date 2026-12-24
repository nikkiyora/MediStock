/* ==========================================================================
   MediStock - Dashboard Controller
   File: frontend/js/dashboard.js
   Purpose: Loads live inventory KPI metrics, recently added medicines, and
            active low-stock/expiry alerts from the Flask backend.
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    const {
        requireAuth,
        initAppShell,
        apiFetch,
        escapeHtml,
        formatDate,
        formatDateTime,
        formatCurrency,
        renderExpiryBadge,
        renderStockBadge,
    } = window.MediStock;

    if (!requireAuth()) return;
    initAppShell();

    const alertBox = document.getElementById('dashboardAlert');
    const recentBody = document.getElementById('recentMedicinesBody');
    const alertsList = document.getElementById('dashboardAlertsList');

    function showError(msg) {
        alertBox.textContent = msg;
        alertBox.classList.remove('hidden');
    }

    async function loadDashboard() {
        try {
            const data = await apiFetch('/dashboard/summary');

            // KPI values
            document.getElementById('statTotalMedicines').textContent =
                Number(data.total_medicines || 0).toLocaleString('en-IN');
            document.getElementById('statAvailableStock').textContent =
                Number(data.total_available_stock || 0).toLocaleString('en-IN');
            document.getElementById('statLowStock').textContent =
                Number(data.low_stock_count || 0).toLocaleString('en-IN');
            document.getElementById('statExpired').textContent =
                Number(data.expired_count || 0).toLocaleString('en-IN');

            document.getElementById('statInventoryValue').textContent =
                `Est. value: ${formatCurrency(data.total_inventory_value || 0)}`;
            document.getElementById('statExpiringSoonHint').textContent =
                `${Number(data.expiring_soon_count || 0)} expiring within 30 days`;

            // Recently added medicines table
            const recent = Array.isArray(data.recently_added) ? data.recently_added : [];
            if (recent.length === 0) {
                recentBody.innerHTML = `
                    <tr>
                        <td colspan="5">
                            <div class="empty-state">
                                <strong>No medicines added yet</strong>
                                <span>Click "+ Add Medicine" to record your first medicine batch.</span>
                            </div>
                        </td>
                    </tr>`;
            } else {
                recentBody.innerHTML = recent.map((med) => `
                    <tr>
                        <td>
                            <strong>${escapeHtml(med.name)}</strong>
                            <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(med.category)}</div>
                        </td>
                        <td>${escapeHtml(med.batch_number)}</td>
                        <td><strong>${Number(med.quantity)}</strong> <span class="text-muted" style="font-size:0.78rem;">/ min ${Number(med.min_stock_level)}</span></td>
                        <td>${formatDate(med.expiry_date)}</td>
                        <td>
                            ${med.expiry_status === 'expired' || med.expiry_status === 'expiring_soon'
                                ? renderExpiryBadge(med.expiry_status, med.days_to_expiry)
                                : renderStockBadge(med.quantity, med.min_stock_level)}
                        </td>
                    </tr>
                `).join('');
            }

            // Recent unread/active notifications
            const alerts = Array.isArray(data.recent_notifications) ? data.recent_notifications : [];
            if (alerts.length === 0) {
                alertsList.innerHTML = `
                    <div class="empty-state">
                        <strong>All clear!</strong>
                        <span>No low-stock or expiry warnings right now.</span>
                    </div>`;
            } else {
                alertsList.innerHTML = alerts.map((notif) => {
                    const isDanger = notif.notification_type === 'expired' || notif.notification_type === 'out_of_stock';
                    const badgeClass = isDanger ? 'badge-danger' : 'badge-warning';
                    const label = String(notif.notification_type || 'alert').replace(/_/g, ' ');
                    return `
                        <div class="notif-item ${notif.status === 'unread' ? 'unread' : ''}">
                            <div>
                                <strong>${escapeHtml(notif.message)}</strong>
                                <div class="notif-meta">${formatDateTime(notif.created_date)}</div>
                            </div>
                            <span class="badge ${badgeClass}" style="text-transform:capitalize;">${escapeHtml(label)}</span>
                        </div>
                    `;
                }).join('');
            }
        } catch (err) {
            showError(err.message);
            recentBody.innerHTML = `
                <tr>
                    <td colspan="5" class="text-center text-muted" style="padding: 24px;">
                        Unable to load dashboard data.
                    </td>
                </tr>`;
            alertsList.innerHTML = `
                <div class="empty-state">
                    <strong>Server unreachable</strong>
                    <span>Start the Flask backend to load live alerts.</span>
                </div>`;
        }
    }

    loadDashboard();
});
