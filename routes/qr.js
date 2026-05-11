/**
 * qr.js
 * Routes: POST /qr/generate  — generate a signed QR token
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

// POST /qr/generate
router.post("/generate", (req, res) => {
    try {
        const {
            qrType,       // "static" | "dynamic"
            merchant,
            accountType,  // "till" | "paybill" | "pochi"
            accountId,    // till / paybill number / phone
            account,      // paybill account number
            amount,
            ref,
            orderId,
            expiry,       // static: "never"|"1m"|"3m"|"6m"|"12m"  dynamic: "5min"|"30min"|"1h"|"24h"
        } = req.body;

        if (!merchant || !accountType || !accountId) {
            return res.status(400).json({ error: "merchant, accountType, and accountId are required" });
        }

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
            payload,   // for display purposes
            expiresAt: payload.expiresAt,
            issuedAt: payload.issuedAt,
        });
    } catch (err) {
        console.error("[QR Generate]", err.message);
        return res.status(500).json({ error: "Failed to generate QR", details: err.message });
    }
});

// POST /qr/verify
router.post("/verify", (req, res) => {
    try {
        const { token } = req.body;
        if (!token) return res.status(400).json({ error: "Token is required" });

        const payload = decodeQRToken(token);
        if (!payload) return res.status(400).json({ valid: false, reason: "Invalid or corrupted QR token" });

        const result = verifyQRSignature(payload);

        return res.json({
            valid: result.valid,
            reason: result.reason,
            merchant: payload.merchant,
            accountType: payload.accountType,
            accountId: payload.accountId,
            qrType: payload.qrType,
            amount: payload.amount,
            expiresAt: payload.expiresAt,
            issuedAt: payload.issuedAt,
            orderId: payload.orderId,
        });
    } catch (err) {
        return res.status(500).json({ valid: false, reason: "Verification error", details: err.message });
    }
});

module.exports = router;
