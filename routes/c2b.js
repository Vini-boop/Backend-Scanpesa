/**
 * c2b.js
 * C2B (Customer to Business) routes
 *
 * POST /c2b/register   — register validation + confirmation URLs with Safaricom
 * POST /c2b/validate   — Safaricom calls this before processing payment
 * POST /c2b/confirm    — Safaricom calls this after payment completes
 */

const express = require("express");
const router = express.Router();
const { getAccessToken } = require("../services/daraja");
const { getMerchantByAccount, updatePaymentStatus } = require("../services/firebase");
const axios = require("axios");

const BASE_URL = process.env.DARAJA_ENV === "production"
    ? "https://api.safaricom.co.ke"
    : "https://sandbox.safaricom.co.ke";

// ── POST /c2b/register ─────────────────────────────────────
// Call this once to register your callback URLs with Safaricom
router.post("/register", async (req, res) => {
    try {
        const shortCode = req.body.shortCode || process.env.BUSINESS_SHORTCODE;
        const baseUrl = process.env.CALLBACK_BASE_URL || process.env.CALLBACK_URL?.replace("/callback", "");

        if (!baseUrl) return res.status(400).json({ error: "CALLBACK_BASE_URL not set in .env" });

        const token = await getAccessToken();
        const response = await axios.post(
            `${BASE_URL}/mpesa/c2b/v1/registerurl`,
            {
                ShortCode: shortCode,
                ResponseType: "Completed",
                ConfirmationURL: `${baseUrl}/c2b/confirm`,
                ValidationURL: `${baseUrl}/c2b/validate`,
            },
            { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } }
        );

        console.log("[C2B] URLs registered:", response.data);
        return res.json({ success: true, data: response.data });
    } catch (err) {
        console.error("[C2B Register]", err.response?.data || err.message);
        return res.status(500).json({ error: "C2B registration failed", details: err.response?.data || err.message });
    }
});

// ── POST /c2b/validate ─────────────────────────────────────
// Safaricom calls this BEFORE processing the payment.
// Return ResultCode 0 to accept, non-zero to reject.
router.post("/validate", async (req, res) => {
    try {
        const { TransID, TransAmount, MSISDN, BillRefNumber, BusinessShortCode } = req.body;

        console.log(`[C2B Validate] TransID: ${TransID} | Amount: ${TransAmount} | Phone: ${MSISDN} | Ref: ${BillRefNumber}`);

        // Check merchant is verified for this shortcode
        const merchant = await getMerchantByAccount(BusinessShortCode || BillRefNumber);

        if (!merchant) {
            console.warn(`[C2B Validate] REJECTED — unverified account: ${BusinessShortCode}`);
            return res.json({ ResultCode: "C2B00011", ResultDesc: "Rejected: Unverified merchant account" });
        }

        if (merchant.status !== "active") {
            console.warn(`[C2B Validate] REJECTED — inactive merchant: ${merchant.merchantId}`);
            return res.json({ ResultCode: "C2B00016", ResultDesc: "Rejected: Merchant account inactive" });
        }

        // Amount sanity check (optional: enforce minimum)
        if (Number(TransAmount) < 1) {
            return res.json({ ResultCode: "C2B00012", ResultDesc: "Rejected: Invalid amount" });
        }

        console.log(`[C2B Validate] ACCEPTED — ${merchant.businessName}`);
        return res.json({ ResultCode: "0", ResultDesc: "Accepted" });
    } catch (err) {
        console.error("[C2B Validate Error]", err.message);
        // Accept on error to avoid blocking legitimate payments — log for review
        return res.json({ ResultCode: "0", ResultDesc: "Accepted" });
    }
});

// ── POST /c2b/confirm ──────────────────────────────────────
// Safaricom calls this AFTER payment completes successfully.
router.post("/confirm", async (req, res) => {
    try {
        const {
            TransID,
            TransAmount,
            MSISDN,
            BillRefNumber,
            BusinessShortCode,
            FirstName,
            MiddleName,
            LastName,
        } = req.body;

        console.log(`[C2B Confirm] TransID: ${TransID} | Amount: ${TransAmount} | Phone: ${MSISDN} | Ref: ${BillRefNumber}`);

        const merchant = await getMerchantByAccount(BusinessShortCode || BillRefNumber);

        if (merchant) {
            // Update payment record if it exists (matched by BillRefNumber as our reference)
            await updatePaymentStatus({
                checkoutRequestID: BillRefNumber,
                resultCode: 0,
                receipt: TransID,
                phone: String(MSISDN),
                amount: Number(TransAmount),
            }).catch(() => { }); // non-blocking — payment may not be in our DB if direct C2B

            console.log(`[C2B Confirm] Payment confirmed for ${merchant.businessName} | KES ${TransAmount} | Receipt: ${TransID}`);
        }

        return res.json({ ResultCode: "0", ResultDesc: "Accepted" });
    } catch (err) {
        console.error("[C2B Confirm Error]", err.message);
        return res.json({ ResultCode: "0", ResultDesc: "Accepted" });
    }
});

module.exports = router;
