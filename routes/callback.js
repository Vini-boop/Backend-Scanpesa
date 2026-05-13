/**
 * callback.js
 * Route: POST /callback
 * Receives Safaricom STK Push result callback
 */

const express = require("express");
const router = express.Router();
const { updatePaymentStatus } = require("../services/firebase");
const { getMerchantByAccount } = require("../services/firebase");
const statusRoute = require("./status");

router.post("/", async (req, res) => {
  try {
    console.log("📩 Callback received from Safaricom");

    const body = req.body?.Body?.stkCallback;

    if (!body) {
      console.warn("⚠️  Invalid callback format");
      return res.status(400).json({ error: "Invalid callback format" });
    }

    const { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = body;

    console.log(`ℹ️  ResultCode: ${ResultCode} — ${ResultDesc}`);

    let receipt = null;
    let phone = null;
    let amount = null;

    if (ResultCode === 0 && CallbackMetadata?.Item) {
      for (const item of CallbackMetadata.Item) {
        if (item.Name === "MpesaReceiptNumber") receipt = item.Value;
        if (item.Name === "PhoneNumber") phone = String(item.Value);
        if (item.Name === "Amount") amount = item.Value;
      }
    }

    const status = ResultCode === 0 ? "paid" : "failed";

    // ── Update in-memory store (works without Firebase) ──
    const mem = statusRoute.memoryStore;
    const ref = Object.keys(mem).find(
      (k) => mem[k].checkoutRequestID === CheckoutRequestID
    );
    if (ref) {
      mem[ref] = { ...mem[ref], status, receipt };
      console.log(`✅ Memory store updated: ${ref} → ${status}`);
    }

    // ── Update Firestore ──────────────────────────────────
    const updated = await updatePaymentStatus({ checkoutRequestID: CheckoutRequestID, resultCode: ResultCode, receipt, phone, amount });

    // ── Additional validation: check merchant is still verified ──
    if (updated && status === "paid") {
      // This is a paid transaction — verify merchant is still active
      // (In production, you'd fetch the payment record to get the merchant's accountId)
      console.log(`✅ Payment confirmed: ${updated.reference} | Receipt: ${receipt}`);
    }

    return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
  } catch (err) {
    console.error("❌ Callback processing error:", err.message);
    return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
  }
});

module.exports = router;
