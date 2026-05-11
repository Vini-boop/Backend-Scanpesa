/**
 * helpers.js
 * Utility functions for the STK Push backend
 */

/**
 * Sanitize phone number to Safaricom format (254XXXXXXXXX)
 * Accepts: 07XXXXXXXX, 7XXXXXXXX, +2547XXXXXXXX, 2547XXXXXXXX
 */
function sanitizePhone(phone) {
  let cleaned = String(phone).replace(/\D/g, ""); // remove non-digits

  if (cleaned.startsWith("0")) {
    cleaned = "254" + cleaned.slice(1);
  } else if (cleaned.startsWith("7") || cleaned.startsWith("1")) {
    cleaned = "254" + cleaned;
  } else if (cleaned.startsWith("254")) {
    // already correct
  }

  if (cleaned.length !== 12) {
    throw new Error(`Invalid phone number: ${phone}`);
  }

  return cleaned;
}

/**
 * Generate timestamp in Safaricom format: YYYYMMDDHHmmss
 */
function getTimestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");

  return (
    now.getFullYear().toString() +
    pad(now.getMonth() + 1) +
    pad(now.getDate()) +
    pad(now.getHours()) +
    pad(now.getMinutes()) +
    pad(now.getSeconds())
  );
}

/**
 * Generate a unique order reference if none provided
 */
function generateReference(prefix = "ORDER") {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 1000);
  return `${prefix}_${timestamp}_${random}`;
}

module.exports = { sanitizePhone, getTimestamp, generateReference };
