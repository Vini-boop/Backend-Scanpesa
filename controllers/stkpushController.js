/**
 * stkpushController.js
 * Handles the /stkpush endpoint logic
 */

const { initiateStkPush } = require("../services/daraja");
const { createPendingPayment } = require("../services/firebase");
const { sanitizePhone, generateReference } = require("../utils/helpers");
const statusRoute = require("../routes/status");

async function handleStkPush(req, res) {
  try {
    const {
      phone,
      amount,
      merchant,
      reference,
      till,
      paybill,
      account,
      description,
    } = req.body;

    // ── Validate required fields ─────────────────────────
    if (!phone) {
      return res.status(400).json({ error: "Phone number is required" });
    }
    if (!amount || isNaN(amount) || Number(amount) <= 0) {
      return res.status(400).json({ error: "Valid amount is required" });
    }
    if (!till && !paybill && !process.env.BUSINESS_SHORTCODE) {
      return res
        .status(400)
        .json({ error: "Till or Paybill number is required" });
    }

    // ── Sanitize phone ───────────────────────────────────
    let sanitizedPhone;
    try {
      sanitizedPhone = sanitizePhone(phone);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    // ── Generate reference if not provided ───────────────
    const orderRef = reference || generateReference("ORDER");

    // ── Initiate STK Push ────────────────────────────────
    console.log(`📲 Sending STK Push to ${sanitizedPhone} for KES ${amount}`);

    const darajaResponse = await initiateStkPush({
      phone: sanitizedPhone,
      amount: Number(amount),
      reference: orderRef,
      description: description || `Pay ${merchant || "Merchant"}`,
      merchant: merchant,
      till,
      paybill,
      account,
    });

    // ── Check Daraja response ────────────────────────────
    if (darajaResponse.ResponseCode !== "0") {
      console.error("❌ Daraja error:", darajaResponse);
      return res.status(502).json({
        error: "STK Push failed",
        details: darajaResponse.ResponseDescription,
      });
    }

    const { CheckoutRequestID, MerchantRequestID } = darajaResponse;

    // ── Save pending payment to Firestore ────────────────
    await createPendingPayment({
      reference: orderRef,
      merchant,
      phone: sanitizedPhone,
      amount: Number(amount),
      till,
      paybill,
      account,
      checkoutRequestID: CheckoutRequestID,
      merchantRequestID: MerchantRequestID,
    });

    // ── Also save to in-memory store (fallback for polling) ──
    statusRoute.memoryStore[orderRef] = {
      status: "pending",
      receipt: null,
      amount: Number(amount),
      checkoutRequestID: CheckoutRequestID,
    };

    console.log(`✅ STK Push initiated | Ref: ${orderRef} | CheckoutID: ${CheckoutRequestID}`);

    return res.status(200).json({
      success: true,
      message: "STK Push sent. Please check your phone.",
      reference: orderRef,
      checkoutRequestID: CheckoutRequestID,
    });
  } catch (err) {
    console.error("❌ STK Push error:", err.message);
    return res.status(500).json({
      error: "Internal server error",
      details: err.message,
    });
  }
}

module.exports = { handleStkPush };
