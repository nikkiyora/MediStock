/* ==========================================================================
   MediStock - Shared API Client & UI Helpers
   File: frontend/js/api.js
   Purpose: Centralizes REST API calls, JWT token storage, role checks,
            shared sidebar/topbar wiring, formatting, and toast messages.
   ========================================================================== */

(function () {
    const TOKEN_KEY = 'medistock_token';
    const USER_KEY = 'medistock_user';

    // When served by Flask (http://127.0.0.1:5000), use same-origin '/api'.
    // If opened directly from disk (file://), point to the local Flask server.
    const API_BASE = window.location.protocol === 'file:'
        ? 'http://127.0.0.1:5000/api'
        : '/api';

    /* ---------- Session Helpers ---------- */
    function getToken() {
        return localStorage.getItem(TOKEN_KEY);
    }

    function getUser() {
        try {
            const raw = localStorage.getItem(USER_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function saveSession(token, user) {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
    }

    function clearSession() {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    }

    function isAdmin() {
        const user = getUser();
        return Boolean(user && String(user.role).toLowerCase() === 'admin');
    }

    function requireAuth() {
        if (!getToken() || !getUser()) {
            window.location.href = 'login.html';
            return false;
        }
        return true;
    }

    function logout() {
        clearSession();
        window.location.href = 'login.html';
    }

    /* ---------- Centralized Fetch Wrapper ---------- */
    async function apiFetch(endpoint, options = {}) {
        const token = getToken();
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {}),
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const config = {
            ...options,
            headers,
        };

        let response;
        try {
            response = await fetch(`${API_BASE}${endpoint}`, config);
        } catch (networkErr) {
            const error = new Error(
                'Cannot connect to the MediStock server. Make sure Flask is running on http://127.0.0.1:5000.'
            );
            error.isNetworkError = true;
            throw error;
        }

        let data = {};
        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
            data = await response.json();
        }

        if (!response.ok) {
            const isAuthEndpoint = endpoint.startsWith('/auth/');
            if (response.status === 401 && !isAuthEndpoint) {
                clearSession();
                window.location.href = 'login.html?reason=expired';
            }
            const error = new Error(data.error || data.message || `Request failed (${response.status})`);
            error.status = response.status;
            error.data = data;
            throw error;
        }

        return data;
    }

    /* ---------- Safety & Formatting Helpers ---------- */
    function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatDate(dateString) {
        if (!dateString) return '—';
        const d = new Date(dateString);
        if (Number.isNaN(d.getTime())) return String(dateString);
        return d.toLocaleDateString('en-IN', {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
        });
    }

    function formatDateTime(dateString) {
        if (!dateString) return '—';
        const d = new Date(dateString);
        if (Number.isNaN(d.getTime())) return String(dateString);
        return d.toLocaleString('en-IN', {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        });
    }

    function formatCurrency(amount) {
        const num = Number(amount);
        if (Number.isNaN(num)) return '₹0.00';
        return `₹${num.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })}`;
    }

    function getInitials(name) {
        if (!name) return 'MS';
        const parts = name.trim().split(/\s+/);
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    /* ---------- Toast Notifications ---------- */
    function ensureToastContainer() {
        let container = document.getElementById('toastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toastContainer';
            container.className = 'toast-container';
            container.setAttribute('aria-live', 'polite');
            document.body.appendChild(container);
        }
        return container;
    }

    function showToast(message, type = 'success', duration = 3500) {
        const container = ensureToastContainer();
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 0.2s ease';
            setTimeout(() => toast.remove(), 220);
        }, duration);
    }

    /* ---------- Shared Authenticated Page Shell ---------- */
    async function refreshAlertBadge() {
        const badge = document.getElementById('sidebarAlertBadge');
        if (!badge || !getToken()) return;
        try {
            const summary = await apiFetch('/dashboard/summary');
            const count = Number(summary.unread_notifications || 0);
            if (count > 0) {
                badge.textContent = count > 99 ? '99+' : String(count);
                badge.classList.remove('hidden');
            } else {
                badge.classList.add('hidden');
            }
        } catch {
            // Silently ignore badge refresh failures so the page keeps working
        }
    }

    function initAppShell() {
        const user = getUser();
        if (user) {
            const nameEl = document.getElementById('topbarUserName');
            const roleEl = document.getElementById('topbarUserRole');
            const avatarEl = document.getElementById('topbarUserAvatar');
            if (nameEl) nameEl.textContent = user.name || 'User';
            if (roleEl) roleEl.textContent = user.role || 'staff';
            if (avatarEl) avatarEl.textContent = getInitials(user.name);
        }

        // Show/hide admin-only UI elements
        document.querySelectorAll('[data-admin-only]').forEach((el) => {
            el.classList.toggle('hidden', !isAdmin());
        });

        // Logout buttons
        document.querySelectorAll('[data-logout-btn]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                logout();
            });
        });

        // Mobile sidebar drawer toggle
        const menuBtn = document.getElementById('mobileMenuBtn');
        const sidebar = document.getElementById('appSidebar');
        const overlay = document.getElementById('sidebarOverlay');

        function closeSidebar() {
            if (sidebar) sidebar.classList.remove('open');
            if (overlay) overlay.classList.remove('open');
        }

        if (menuBtn && sidebar && overlay) {
            menuBtn.addEventListener('click', () => {
                sidebar.classList.toggle('open');
                overlay.classList.toggle('open');
            });
            overlay.addEventListener('click', closeSidebar);
        }

        refreshAlertBadge();
    }

    /* ---------- Medicine Status Helpers ---------- */
    function renderExpiryBadge(status, daysToExpiry) {
        if (status === 'expired') {
            return '<span class="badge badge-danger">Expired</span>';
        }
        if (status === 'expiring_soon') {
            const label = typeof daysToExpiry === 'number'
                ? `Expiring (${daysToExpiry}d)`
                : 'Expiring Soon';
            return `<span class="badge badge-warning">${escapeHtml(label)}</span>`;
        }
        return '<span class="badge badge-success">Valid</span>';
    }

    function renderStockBadge(quantity, minLevel) {
        const qty = Number(quantity);
        const min = Number(minLevel);
        if (qty <= 0) {
            return '<span class="badge badge-danger">Out of Stock</span>';
        }
        if (qty <= min) {
            return '<span class="badge badge-warning">Low Stock</span>';
        }
        return '<span class="badge badge-success">In Stock</span>';
    }

    // Expose public helpers on window.MediStock
    window.MediStock = {
        API_BASE,
        getToken,
        getUser,
        saveSession,
        clearSession,
        isAdmin,
        requireAuth,
        logout,
        apiFetch,
        escapeHtml,
        formatDate,
        formatDateTime,
        formatCurrency,
        showToast,
        initAppShell,
        refreshAlertBadge,
        renderExpiryBadge,
        renderStockBadge,
    };
})();
