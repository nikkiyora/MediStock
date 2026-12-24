/* ==========================================================================
   MediStock - Expiry Tracking & Notifications Controller
   File: frontend/js/expiry.js
   Purpose: Filters medicines by expiry status and manages low-stock / expiry
            alert notifications (sync, mark read, mark all read).
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    const {
        requireAuth,
        initAppShell,
        apiFetch,
        escapeHtml,
        formatDate,
        formatDateTime,
        showToast,
        refreshAlertBadge,
        renderExpiryBadge,
    } = window.MediStock;

    if (!requireAuth()) return;
    initAppShell();

    const pageAlert = document.getElementById('expiryPageAlert');
    const expiryFilter = document.getElementById('expiryFilter');
    const expiryTableBody = document.getElementById('expiryTableBody');
    const notificationsFeed = document.getElementById('notificationsFeed');
    const notifTotalLabel = document.getElementById('notifTotalLabel');

    async function loadExpiry() {
        const filter = expiryFilter.value;
        const data = await apiFetch(`/expiry?filter=${encodeURIComponent(filter)}`);
        const counts = data.counts || {};

        document.getElementById('expCountExpired').textContent = Number(counts.expired || 0);
        document.getElementById('expCountSoon').textContent = Number(counts.expiring_soon || 0);
        document.getElementById('expCountValid').textContent = Number(counts.valid || 0);

        const meds = Array.isArray(data.medicines) ? data.medicines : [];
        if (meds.length === 0) {
            expiryTableBody.innerHTML = `
                <tr>
                    <td colspan="6">
                        <div class="empty-state">
                            <strong>No medicines in this category</strong>
                            <span>Switch the filter dropdown above to view other batches.</span>
                        </div>
                    </td>
                </tr>`;
            return;
        }

        expiryTableBody.innerHTML = meds.map((med) => {
            const days = Number(med.days_to_expiry);
            const daysText = days < 0
                ? `${Math.abs(days)}d ago`
                : days === 0
                    ? 'Today'
                    : `${days}d left`;
            return `
                <tr>
                    <td>
                        <strong>${escapeHtml(med.name)}</strong>
                        <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(med.medicine_id)}</div>
                    </td>
                    <td>${escapeHtml(med.batch_number)}</td>
                    <td>${Number(med.quantity)}</td>
                    <td>${formatDate(med.expiry_date)}</td>
                    <td><strong>${escapeHtml(daysText)}</strong></td>
                    <td>${renderExpiryBadge(med.expiry_status, med.days_to_expiry)}</td>
                </tr>
            `;
        }).join('');
    }

    async function loadNotifications() {
        const data = await apiFetch('/notifications');
        const list = Array.isArray(data.notifications) ? data.notifications : [];
        const unread = list.filter((n) => n.status === 'unread').length;

        document.getElementById('expCountUnread').textContent = unread;
        notifTotalLabel.textContent = `${list.length} ${list.length === 1 ? 'alert' : 'alerts'}`;

        if (list.length === 0) {
            notificationsFeed.innerHTML = `
                <div class="empty-state">
                    <strong>No notifications</strong>
                    <span>Everything in your inventory looks healthy right now.</span>
                </div>`;
            return;
        }

        notificationsFeed.innerHTML = list.map((notif) => {
            const isDanger = notif.notification_type === 'expired' || notif.notification_type === 'out_of_stock';
            const badgeClass = isDanger ? 'badge-danger' : 'badge-warning';
            const typeLabel = String(notif.notification_type || 'alert').replace(/_/g, ' ');
            const isUnread = notif.status === 'unread';

            return `
                <div class="notif-item ${isUnread ? 'unread' : ''}">
                    <div style="flex:1; min-width:0;">
                        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:4px;">
                            <span class="badge ${badgeClass}" style="text-transform:capitalize;">${escapeHtml(typeLabel)}</span>
                            ${isUnread ? '<span class="badge badge-info">New</span>' : ''}
                        </div>
                        <strong>${escapeHtml(notif.message)}</strong>
                        <div class="notif-meta">${formatDateTime(notif.created_date)}</div>
                    </div>
                    ${isUnread ? `
                        <button type="button" class="btn btn-secondary btn-sm" data-read-id="${escapeHtml(notif.notification_id)}">
                            Mark Read
                        </button>
                    ` : ''}
                </div>
            `;
        }).join('');
    }

    async function refreshAll() {
        pageAlert.classList.add('hidden');
        try {
            await Promise.all([loadExpiry(), loadNotifications()]);
            refreshAlertBadge();
        } catch (err) {
            pageAlert.textContent = err.message;
            pageAlert.classList.remove('hidden');
        }
    }

    // Filter dropdown
    expiryFilter.addEventListener('change', async () => {
        try {
            await loadExpiry();
        } catch (err) {
            pageAlert.textContent = err.message;
            pageAlert.classList.remove('hidden');
        }
    });

    // Scan & refresh alerts
    document.getElementById('syncAlertsBtn').addEventListener('click', async () => {
        try {
            await apiFetch('/notifications/sync', { method: 'POST' });
            showToast('Inventory scanned and alerts refreshed.');
            await refreshAll();
        } catch (err) {
            showToast(err.message, 'danger');
        }
    });

    // Mark all read
    document.getElementById('markAllReadBtn').addEventListener('click', async () => {
        try {
            await apiFetch('/notifications/read-all', { method: 'PUT' });
            showToast('All notifications marked as read.');
            await refreshAll();
        } catch (err) {
            showToast(err.message, 'danger');
        }
    });

    // Individual mark read
    notificationsFeed.addEventListener('click', async (e) => {
        const btn = e.target.closest('button[data-read-id]');
        if (!btn) return;
        const id = btn.getAttribute('data-read-id');
        try {
            await apiFetch(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PUT' });
            showToast('Notification marked as read.');
            await refreshAll();
        } catch (err) {
            showToast(err.message, 'danger');
        }
    });

    refreshAll();
});
