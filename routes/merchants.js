/**
 * merchants.js
 * Merchant onboarding, verification, and lookup routes
 *
 * POST /merchants/register     — submit merchant onboarding
 * POST /merchants/verify       — confirm verification code
 * GET  /merchants/:merchantId  — get merchant profile (admin/internal)
 */

const express = require("express");
const router = express.Router();
const {
    createMerchant,
    getMerchantById,
    getMerchantByAccount,
    updateMerchant,
    saveVerificationCode,
    getVerificationCode,
    markVerificationUsed,
} = require("../services/firebase");
const { sanitizePhone, generateReference } = require("../utils/helpers");

// ── POST /merchants/register ───────────────────────────────
router.post("/register", async (req, res) => {
    try {
        const {
            businessName,
            accountType,   // "till" | "paybill" | "pochi" | "sendmoney"
            accountId,     // till number / paybill number / phone
            accountNumber, // paybill account number (optional)
            phone,         // registered business phone
            ownerName,
            nationalId,
        } = req.body;

        // Basic validation
        if (!businessName?.trim()) return res.status(400).json({ error: "Business name is required" });
        if (!accountType || !["till", "paybill", "pochi", "sendmoney"].includes(accountType)) {
            return res.status(400).json({ error: "Valid accountType is required: till, paybill, pochi, sendmoney" });
        }
        if (!accountId?.trim()) return res.status(400).json({ error: "Account ID (till/paybill/phone) is required" });
        if (!phone?.trim()) return res.status(400).json({ error: "Business phone number is required" });

        let sanitizedPhone;
        try { sanitizedPhone = sanitizePhone(phone); }
        catch { return res.status(400).json({ error: "Invalid phone number format" }); }

        // For pochi/sendmoney, accountId IS a phone number — sanitize it
        let sanitizedAccountId = String(accountId).trim();
        if (accountType === "pochi" || accountType === "sendmoney") {
            try { sanitizedAccountId = sanitizePhone(sanitizedAccountId); }
            catch { return res.status(400).json({ error: "Invalid phone number for accountId" }); }
        }

        // Check if account already registered
        const existing = await getMerchantByAccount(sanitizedAccountId);
        if (existing) {
            return res.status(409).json({ error: "This account is already registered and verified on the platform" });
        }

        const merchantId = await createMerchant({
            businessName: businessName.trim(),
            accountType,
            accountId: sanitizedAccountId,
            accountNumber: accountNumber?.trim() || null,
            phone: sanitizedPhone,
            ownerName: ownerName?.trim() || null,
            nationalId: nationalId?.trim() || null,
        });

        // Generate a 6-digit verification code
        const code = String(Math.floor(100000 + Math.random() * 900000));
        await saveVerificationCode(merchantId, code);

        console.log(`[Merchant] Registered: ${merchantId} | ${businessName} | ${accountType}:${accountId}`);
        console.log(`[Merchant] Verification code for ${merchantId}: ${code}`); // In production: send via SMS

        return res.status(201).json({
            success: true,
            merchantId,
            message: "Registration submitted. Check your phone for a verification code.",
            // In production, remove the code from the response — send via SMS only
            // Included here for sandbox/testing purposes
            _devCode: process.env.DARAJA_ENV !== "production" ? code : undefined,
        });
    } catch (err) {
        console.error("[Merchant Register]", err.message);
        return res.status(500).json({ error: "Registration failed", details: err.message });
    }
});

// ── POST /merchants/verify ─────────────────────────────────
router.post("/verify", async (req, res) => {
    try {
        const { merchantId, code } = req.body;
        if (!merchantId || !code) return res.status(400).json({ error: "merchantId and code are required" });

        const merchant = await getMerchantById(merchantId);
        if (!merchant) return res.status(404).json({ error: "Merchant not found" });
        if (merchant.verified) return res.json({ success: true, message: "Already verified" });

        const record = await getVerificationCode(merchantId);
        if (!record) return res.status(400).json({ error: "No verification code found. Please re-register." });
        if (record.used) return res.status(400).json({ error: "Verification code already used" });
        if (Date.now() > record.expiresAt) return res.status(400).json({ error: "Verification code expired. Please re-register." });
        if (record.code !== String(code).trim()) return res.status(400).json({ error: "Incorrect verification code" });

        await markVerificationUsed(merchantId);
        await updateMerchant(merchantId, { verified: true, status: "active", verifiedAt: Date.now() });

        console.log(`[Merchant] Verified: ${merchantId} | ${merchant.businessName}`);

        return res.json({
            success: true,
            merchantId,
            message: "Merchant verified successfully. You can now generate QR codes.",
        });
    } catch (err) {
        console.error("[Merchant Verify]", err.message);
        return res.status(500).json({ error: "Verification failed", details: err.message });
    }
});

// ── GET /merchants/:merchantId ─────────────────────────────
router.get("/:merchantId", async (req, res) => {
    try {
        const merchant = await getMerchantById(req.params.merchantId);
        if (!merchant) return res.status(404).json({ error: "Merchant not found" });

        // Strip sensitive fields before returning
        const { nationalId, ...safe } = merchant;
        return res.json({ success: true, merchant: safe });
    } catch (err) {
        return res.status(500).json({ error: "Failed to fetch merchant" });
    }
});

// ── GET /merchants/lookup/:accountId ──────────────────────
router.get("/lookup/:accountId", async (req, res) => {
    try {
        const merchant = await getMerchantByAccount(req.params.accountId);
        if (!merchant) return res.status(404).json({ verified: false, error: "Account not found or not verified" });
        const { nationalId, ...safe } = merchant;
        return res.json({ verified: true, merchant: safe });
    } catch (err) {
        return res.status(500).json({ error: "Lookup failed" });
    }
});

module.exports = router;
