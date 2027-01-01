/**
 * Google Analytics 4 measurement ID (« G-XXXXXXXXXX »): public by nature, never a secret key.
 * Empty: no banner, no script, no cookie, and nginx keeps Google out of the CSP. Filling it is the
 * only step to start measuring; it also completes the privacy policy (signup/legal-content.ts).
 */
export const MEASUREMENT_ID = '' as string;
