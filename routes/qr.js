/**
 * qr.js
 * Routes: POST /qr/generate  — generate a signed QR token (verified merchants only)
 *         POST /qr/verify    — verify a QR token before payment
 */

const express = require("express");
const router = express.Router();
const {
    buildStaticQR,
    buildDynamicQR,
    verifyQRSignature,
    encodeQRToken,
    decodeQRToken,
} = require("../services/qrSecurity");
const { getMerchantByAccount } = require("../services/firebase");

// POST /qr/generate
router.post("/generate", async (req, res) => {
    try {
        const {
            qrType,        // "static" | "dynamic"
            merchant,
            accountType,   // "till" | "paybill" | "pochi" | "sendmoney"
            accountId,     // till / paybill number / phone
            account,       // paybill account number
            amount,
            ref,
            orderId,
            expiry,
            merchantId,    // optional: skip DB check if provided and verified
            skipVerification, // true only in sandbox/dev mode
        } = req.body;

        if (!merchant || !accountType || !accountId) {
            return res.status(400).json({ error: "merchant, accountType, and accountId are required" });
        }

        // ── Merchant verification gate ─────────────────────
        // In production, always verify. In sandbox, allow bypass with explicit flag.
        const isSandbox = process.env.DARAJA_ENV !== "production";
        const bypassAllowed = isSandbox && skipVerification === true;

        if (!bypassAllowed) {
            const verifiedMerchant = await getMerchantByAccount(accountId).catch(() => null);
            if (!verifiedMerchant) {
                return res.status(403).json({
                    error: "Account not verified",
                    message: "This account has not completed merchant verification. Register at /merchants/register first.",
                    requiresOnboarding: true,
                });
            }
        }

        // ── Build QR payload ───────────────────────────────
        let payload;
        if (qrType === "dynamic") {
            if (!amount || Number(amount) < 1) {
                return res.status(400).json({ error: "Dynamic QR requires a valid amount" });
            }
            payload = buildDynamicQR({ merchant, accountType, accountId, account, amount: Number(amount), orderId, expiry });
        } else {
            payload = buildStaticQR({ merchant, accountType, accountId, account, amount: amount ? Number(amount) : null, ref, expiry });
        }

        const token = encodeQRToken(payload);

        return res.json({
            success: true,
            token,
            payload,
            expiresAt: payload.expiresAt,
            issuedAt: payload.issuedAt,
        });
    } catch (err) {
        console.error("[QR Generate]", err.message);
        return res.status(500).json({ error: "Failed to generate QR", details: err.message });
    }
});

// POST /qr/verify
router.post("/verify", async (req, res) => {
    try {
        const { token } = req.body;
        if (!token) return res.status(400).json({ error: "Token is required" });

        const payload = decodeQRToken(token);
        if (!payload) return res.status(400).json({ valid: false, reason: "Invalid or corrupted QR token" });

        const result = verifyQRSignature(payload);

        // Also check merchant is still active (catches revoked/suspended merchants)
        if (result.valid) {
            const merchant = await getMerchantByAccount(payload.accountId).catch(() => null);
            if (!merchant && process.env.DARAJA_ENV === "production") {
                return res.json({ valid: false, reason: "Merchant account is no longer active or verified" });
            }
        }

        return res.json({
            valid: result.valid,
            reason: result.reason,
            merchant: payload.merchant,
            accountType: payload.accountType,
            accountId: payload.accountId,
            account: payload.account || null,
            qrType: payload.qrType,
            amount: payload.amount,
            expiresAt: payload.expiresAt,
        });
    } catch (err) {
        console.error("[QR Verify]", err.message);
        return res.status(500).json({ error: "Verification failed", details: err.message });
    }
});

module.exports = router;
