/**
 * app.js
 * M-Pesa STK Push Backend — Entry Point
 */

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const morgan = require("morgan");

const stkPushRoutes = require("./routes/stkpush");
const callbackRoutes = require("./routes/callback");
const statusRoutes = require("./routes/status");
const qrRoutes = require("./routes/qr");

const app = express();
const PORT = process.env.PORT || 5000;

// ── Middleware ─────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

// ── Health Check ───────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({
    status: "running",
    service: "M-Pesa STK Push API",
    version: "1.0.0",
    environment: process.env.DARAJA_ENV || "sandbox",
    endpoints: {
      stkpush: "POST /stkpush",
      callback: "POST /callback",
    },
  });
});

// ── Routes ─────────────────────────────────────────────────
app.use("/stkpush", stkPushRoutes);
app.use("/callback", callbackRoutes);
app.use("/status", statusRoutes);
app.use("/qr", qrRoutes);

// ── 404 Handler ────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// ── Global Error Handler ───────────────────────────────────
app.use((err, req, res, next) => {
  console.error("💥 Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

// ── Start Server ───────────────────────────────────────────
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Backend running on port ${PORT}`);
  console.log(`Environment: ${process.env.DARAJA_ENV || "sandbox"}`);
});
