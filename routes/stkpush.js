/**
 * stkpush.js
 * Route: POST /stkpush
 * Triggers M-Pesa STK Push
 */

const express = require("express");
const router = express.Router();
const { handleStkPush } = require("../controllers/stkpushController");

/**
 * POST /stkpush
 * Body: { phone, amount, merchant, reference, till?, paybill?, account?, description? }
 */
router.post("/", handleStkPush);

module.exports = router;
