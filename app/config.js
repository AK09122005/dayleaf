/*
 * Dayleaf build configuration.
 * Edit this file before making a release build.
 */
(function (root) {
  'use strict';

  root.DAYLEAF_CONFIG = {
    appName: 'Dayleaf',
    tagline: 'Small habits, deep roots.',

    /*
     * 'direct' : APK / PWA build. Pro is unlocked with a license key bought
     *            through paymentUrl (Razorpay, Gumroad, Lemon Squeezy, ...).
     * 'play'   : Google Play build. Pro is unlocked ONLY through Google Play
     *            Billing. License-key entry and external payment links are
     *            hidden to comply with Play's payments policy.
     */
    distribution: 'direct',

    // Used by the 'direct' build only. Leave empty to hide the buy button.
    paymentUrl: '',

    // Shown fallback when Play Billing price is unavailable (before connection).
    priceLabel: '₹149',

    /*
     * Public contact address shown in Settings and on the privacy policy page.
     * Replace this with a dedicated support address before publishing if you
     * prefer (for example support@yourdomain.com).
     */
    supportEmail: 'uniquegene09@gmail.com',

    // Public URL of the hosted privacy policy (GitHub Pages launch site).
    privacyUrl: 'privacy.html'
  };
})(typeof window !== 'undefined' ? window : globalThis);
