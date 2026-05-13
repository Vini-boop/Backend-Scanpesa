/**
 * app.js
 * ScanPesa Backend — Entry Point
 */

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const morgan = require("morgan");

const stkPushRoutes = require("./routes/stkpush");
const callbackRoutes = require("./routes/callback");
const statusRoutes = require("./routes/status");
const qrRoutes = require("./routes/qr");
const merchantRoutes = require("./routes/merchants");
const c2bRoutes = require("./routes/c2b");

const app = express();
const PORT = process.env.PORT || 5000;

// ── Middleware ─────────────────────────────────────────────
const allowedOrigin = process.env.ALLOWED_ORIGIN;
app.use(cors(allowedOrigin ? {
  origin: [allowedOrigin, "http://localhost:5173", "http://localhost:4173"],
  credentials: true,
} : {})); // open CORS in dev/sandbox
app.use(express.json());
app.use(morgan("dev"));

// ── Health Check ───────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({
    status: "running",
    service: "ScanPesa API",
    version: "2.0.0",
    environment: process.env.DARAJA_ENV || "sandbox",
    endpoints: {
      stkpush: "POST /stkpush",
      callback: "POST /callback",
      status: "GET  /status/:reference",
      qr: "POST /qr/generate | POST /qr/verify",
      merchants: "POST /merchants/register | POST /merchants/verify | GET /merchants/:id",
      c2b: "POST /c2b/register | POST /c2b/validate | POST /c2b/confirm",
    },
  });
});

// ── Routes ─────────────────────────────────────────────────
app.use("/stkpush", stkPushRoutes);
app.use("/callback", callbackRoutes);
app.use("/status", statusRoutes);
app.use("/qr", qrRoutes);
app.use("/merchants", merchantRoutes);
app.use("/c2b", c2bRoutes);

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
  console.log(`ScanPesa backend running on port ${PORT}`);
  console.log(`Environment: ${process.env.DARAJA_ENV || "sandbox"}`);
});
