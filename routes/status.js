/**
 * status.js
 * Route: GET /status/:reference
 * Returns payment status — used by frontend polling fallback
 */
const express = require("express");
const router = express.Router();
const admin = require("firebase-admin");

// In-memory store as fallback when Firebase is not configured
const memoryStore = {};

// Export so stkpushController can write to it
router.memoryStore = memoryStore;

router.get("/:reference", async (req, res) => {
    const { reference } = req.params;

    // ── Try Firestore first ──────────────────────────────
    try {
        if (admin.apps.length > 0) {
            const db = admin.firestore();
            const doc = await db.collection("payments").doc(reference).get();
            if (doc.exists) {
                const data = doc.data();
                return res.json({
                    status: data.status,
                    receipt: data.receipt || null,
                    amount: data.amount || null,
                });
            }
        }
    } catch (_) { /* fall through to memory store */ }

    // ── Fallback: in-memory store ────────────────────────
    const record = memoryStore[reference];
    if (record) {
        return res.json(record);
    }

    return res.json({ status: "pending" });
});

module.exports = router;
