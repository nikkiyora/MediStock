/* ==========================================================================
   MediStock - Login & Registration Controller
   File: frontend/js/auth.js
   Purpose: Handles login, registration, form validation,
            password visibility, and authentication requests.
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {

    const {
        apiFetch,
        getToken,
        getUser,
        saveSession
    } = window.MediStock;


    // Redirect already authenticated users.

    if (getToken() && getUser()) {
        window.location.href = 'dashboard.html';
        return;
    }


    // HTML Elements.

    const tabLogin = document.getElementById('tabLogin');
    const tabRegister = document.getElementById('tabRegister');

    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');

    const authAlert = document.getElementById('authAlert');

    const authHeading = document.getElementById('authHeading');
    const authSubheading = document.getElementById('authSubheading');


    // Display messages.

    function showAlert(message, type = 'danger') {

        authAlert.className = `alert alert-${type}`;
        authAlert.textContent = message;
        authAlert.classList.remove('hidden');

    }


    function clearAlert() {

        authAlert.classList.add('hidden');
        authAlert.textContent = '';

    }


    // Switch Login / Registration tabs.

    function switchTab(mode) {

        const isRegister = mode === 'register';

        tabLogin.classList.toggle('active', !isRegister);
        tabRegister.classList.toggle('active', isRegister);

        tabLogin.setAttribute(
            'aria-selected',
            String(!isRegister)
        );

        tabRegister.setAttribute(
            'aria-selected',
            String(isRegister)
        );

        loginForm.classList.toggle('hidden', isRegister);
        registerForm.classList.toggle('hidden', !isRegister);

        authHeading.textContent = isRegister
            ? 'Create your account'
            : 'Welcome back';

        authSubheading.textContent = isRegister
            ? 'Register to start managing medicines, stock levels, and alerts.'
            : 'Sign in with your email and password to access MediStock.';

        clearAlert();

    }


    // Handle URL parameters.

    const params = new URLSearchParams(window.location.search);

    if (params.get('tab') === 'register') {

        switchTab('register');

    } else if (params.get('reason') === 'expired') {

        showAlert(
            'Your session has expired. Please sign in again.',
            'warning'
        );

    }


    // Tab events.

    tabLogin.addEventListener('click', () => {
        switchTab('login');
    });

    tabRegister.addEventListener('click', () => {
        switchTab('register');
    });


    // Password visibility.

    document.querySelectorAll('.password-toggle').forEach((btn) => {

        btn.addEventListener('click', () => {

            const targetId = btn.getAttribute('data-target');

            const input = document.getElementById(targetId);

            if (!input) return;

            const isHidden = input.type === 'password';

            input.type = isHidden ? 'text' : 'password';

            btn.textContent = isHidden ? 'Hide' : 'Show';

        });

    });


    // Email validation.

    function isValidEmail(email) {

        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    }


    /* ==========================================================
       LOGIN
       ========================================================== */

    loginForm.addEventListener('submit', async (e) => {

        e.preventDefault();

        clearAlert();

        const email = document
            .getElementById('loginEmail')
            .value
            .trim()
            .toLowerCase();

        const password = document
            .getElementById('loginPassword')
            .value;

        const submitBtn = document.getElementById('loginSubmitBtn');


        // Validate inputs.

        if (!isValidEmail(email)) {

            showAlert('Please enter a valid email address.');
            return;

        }

        if (password.length < 6) {

            showAlert('Password must be at least 6 characters long.');
            return;

        }


        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in...';


        try {

            const data = await apiFetch('/auth/login', {

                method: 'POST',

                body: JSON.stringify({
                    email,
                    password
                })

            });


            // Verify expected API response.

            if (!data.token || !data.user) {

                throw new Error(
                    'Invalid login response received from server.'
                );

            }


            // Save user session.

            saveSession(data.token, data.user);


            showAlert(
                'Login successful! Redirecting to dashboard...',
                'success'
            );


            setTimeout(() => {

                window.location.href = 'dashboard.html';

            }, 350);


        } catch (err) {

            showAlert(err.message);

            submitBtn.disabled = false;
            submitBtn.textContent = 'Sign In';

        }

    });



    /* ==========================================================
       REGISTRATION
       ========================================================== */

    registerForm.addEventListener('submit', async (e) => {

        e.preventDefault();

        clearAlert();


        const name = document
            .getElementById('regName')
            .value
            .trim();

        const email = document
            .getElementById('regEmail')
            .value
            .trim()
            .toLowerCase();

        const password = document
            .getElementById('regPassword')
            .value;

        const confirmPassword = document
            .getElementById('regConfirmPassword')
            .value;

        const submitBtn = document.getElementById('registerSubmitBtn');


        // Validate name.

        if (name.length < 2) {

            showAlert(
                'Please enter your full name (at least 2 characters).'
            );

            return;

        }


        // Validate email.

        if (!isValidEmail(email)) {

            showAlert('Please enter a valid email address.');

            return;

        }


        // Validate password.

        if (password.length < 6) {

            showAlert('Password must be at least 6 characters long.');

            return;

        }


        // Confirm password.

        if (password !== confirmPassword) {

            showAlert(
                'Passwords do not match. Please re-enter them.'
            );

            return;

        }


        submitBtn.disabled = true;
        submitBtn.textContent = 'Creating account...';


        try {

            // Public registration does not send a role.
            // Backend independently enforces Staff privileges.

            const data = await apiFetch('/auth/register', {

                method: 'POST',

                body: JSON.stringify({
                    name,
                    email,
                    password
                })

            });


            // Verify expected API response.

            if (!data.token || !data.user) {

                throw new Error(
                    'Invalid registration response received from server.'
                );

            }


            // Save session.

            saveSession(data.token, data.user);


            showAlert(
                'Account created successfully! Redirecting...',
                'success'
            );


            setTimeout(() => {

                window.location.href = 'dashboard.html';

            }, 350);


        } catch (err) {

            showAlert(err.message);

            submitBtn.disabled = false;
            submitBtn.textContent = 'Create Account';

        }

    });

});