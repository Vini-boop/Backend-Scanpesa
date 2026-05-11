/**
 * qrSecurity.js
 * Cryptographic QR signing, verification, and merchant binding.
 * Prevents: account substitution, QR tampering, payment redirection,
 *           duplicate fraud, fake merchant impersonation.
 */

const crypto = require("crypto");
require("dotenv").config();

const SECRET = process.env.QR_SECRET || "scanpesa-default-secret-change-in-production";

// ── Expiry options ─────────────────────────────────────────
const STATIC_EXPIRY_OPTIONS = {
    never: null,
    "1m": 30 * 24 * 60 * 60 * 1000,
    "3m": 90 * 24 * 60 * 60 * 1000,
    "6m": 180 * 24 * 60 * 60 * 1000,
    "12m": 365 * 24 * 60 * 60 * 1000,
};

const DYNAMIC_EXPIRY_OPTIONS = {
    "5min": 5 * 60 * 1000,
    "30min": 30 * 60 * 1000,
    "1h": 60 * 60 * 1000,
    "24h": 24 * 60 * 60 * 1000,
};

/**
 * Generate a cryptographic HMAC signature for a QR payload.
 * Binds: merchant, account, type, issuedAt, expiresAt
 */
function signQRPayload(payload) {
    const data = [
        payload.merchant,
        payload.accountType,
        payload.accountId,
        payload.qrType,
        payload.issuedAt,
        payload.expiresAt || "never",
        payload.orderId || "",
        payload.amount || "",
    ].join("|");

    return crypto.createHmac("sha256", SECRET).update(data).digest("hex");
}

/**
 * Verify a QR signature — returns { valid, reason }
 */
function verifyQRSignature(payload) {
    if (!payload.sig) return { valid: false, reason: "Missing security signature" };

    const expected = signQRPayload(payload);
    const match = crypto.timingSafeEqual(
        Buffer.from(payload.sig, "hex"),
        Buffer.from(expected, "hex")
    );

    if (!match) return { valid: false, reason: "Security signature mismatch — QR may have been tampered" };

    // Check expiry
    if (payload.expiresAt && Date.now() > payload.expiresAt) {
        return { valid: false, reason: "QR code has expired" };
    }

    return { valid: true, reason: "OK" };
}

/**
 * Build a signed static QR payload (long-lived, merchant-bound)
 */
function buildStaticQR({ merchant, accountType, accountId, account, amount, ref, expiry }) {
    const issuedAt = Date.now();
    const expiryMs = STATIC_EXPIRY_OPTIONS[expiry] ?? null;
    const expiresAt = expiryMs ? issuedAt + expiryMs : null;

    const payload = {
        merchant,
        accountType,   // "till" | "paybill" | "pochi"
        accountId,     // till number / paybill number / phone
        account: account || null,
        amount: amount || null,
        ref: ref || null,
        qrType: "static",
        issuedAt,
        expiresAt,
        orderId: null,
    };

    payload.sig = signQRPayload(payload);
    return payload;
}

/**
 * Build a signed dynamic QR payload (short-lived, transaction-bound)
 */
function buildDynamicQR({ merchant, accountType, accountId, account, amount, orderId, expiry }) {
    const issuedAt = Date.now();
    const expiryMs = DYNAMIC_EXPIRY_OPTIONS[expiry] ?? DYNAMIC_EXPIRY_OPTIONS["30min"];
    const expiresAt = issuedAt + expiryMs;

    const payload = {
        merchant,
        accountType,
        accountId,
        account: account || null,
        amount: amount || null,
        ref: null,
        qrType: "dynamic",
        issuedAt,
        expiresAt,
        orderId: orderId || `TXN-${Date.now()}`,
    };

    payload.sig = signQRPayload(payload);
    return payload;
}

/**
 * Encode a QR payload into a URL-safe base64 token
 */
function encodeQRToken(payload) {
    return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

/**
 * Decode a QR token back to payload
 */
function decodeQRToken(token) {
    try {
        return JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    } catch {
        return null;
    }
}

module.exports = {
    buildStaticQR,
    buildDynamicQR,
    verifyQRSignature,
    encodeQRToken,
    decodeQRToken,
    STATIC_EXPIRY_OPTIONS,
    DYNAMIC_EXPIRY_OPTIONS,
};
