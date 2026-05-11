/**
 * test-api.js
 * Run: node test-api.js
 *
 * Tests all backend API endpoints systematically.
 * Green ✅ = passed | Red ❌ = failed
 */

const BASE = "http://localhost:5000";

let passed = 0;
let failed = 0;

async function request(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

function assert(label, condition, info = "") {
  if (condition) {
    console.log(`  ✅ ${label}`);
    passed++;
  } else {
    console.log(`  ❌ ${label} ${info}`);
    failed++;
  }
}

// ── Helper: test phone sanitizer inline ───────────────────────────
function sanitizePhone(phone) {
  let cleaned = String(phone).replace(/\D/g, "");
  if (cleaned.startsWith("0"))   cleaned = "254" + cleaned.slice(1);
  else if (cleaned.startsWith("7") || cleaned.startsWith("1")) cleaned = "254" + cleaned;
  return cleaned;
}

// ═══════════════════════════════════════════════════════════
// TESTS
// ═══════════════════════════════════════════════════════════
async function run() {
  console.log("\n═══════════════════════════════════════════");
  console.log("  M-Pesa STK Push API — Test Suite");
  console.log("═══════════════════════════════════════════\n");

  // ── 1. Health Check ─────────────────────────────────────
  console.log("📋 [1] Health Check");
  const health = await request("GET", "/");
  assert("Returns 200",          health.status === 200);
  assert("Has status field",     health.data.status === "running");
  assert("Has endpoints listed", !!health.data.endpoints?.stkpush);
  console.log();

  // ── 2. 404 handler ──────────────────────────────────────
  console.log("📋 [2] 404 Handler");
  const notFound = await request("GET", "/nonexistent");
  assert("Returns 404", notFound.status === 404);
  console.log();

  // ── 3. STK Push — Validation: missing phone ─────────────
  console.log("📋 [3] Validation — Missing Phone");
  const r3 = await request("POST", "/stkpush", { amount: 200, till: "123456" });
  assert("Returns 400",             r3.status === 400);
  assert("Error mentions phone",    r3.data.error?.toLowerCase().includes("phone"));
  console.log();

  // ── 4. STK Push — Validation: invalid amount ────────────
  console.log("📋 [4] Validation — Invalid Amount");
  const r4 = await request("POST", "/stkpush", { phone: "0712345678", amount: -1, till: "123456" });
  assert("Returns 400",             r4.status === 400);
  assert("Error mentions amount",   r4.data.error?.toLowerCase().includes("amount"));
  console.log();

  // ── 5. STK Push — Validation: zero amount ───────────────
  console.log("📋 [5] Validation — Zero Amount");
  const r5 = await request("POST", "/stkpush", { phone: "0712345678", amount: 0, till: "123456" });
  assert("Returns 400", r5.status === 400);
  console.log();

  // ── 6. Phone Sanitizer unit tests ───────────────────────
  console.log("📋 [6] Phone Sanitizer Logic");
  assert("07XX → 2547XX",        sanitizePhone("0712345678") === "254712345678");
  assert("7XX  → 2547XX",        sanitizePhone("712345678")  === "254712345678");
  assert("254XX stays",          sanitizePhone("254712345678") === "254712345678");
  assert("+254XX → 254XX",       sanitizePhone("+254712345678") === "254712345678");
  console.log();

  // ── 7. Callback — Success payload ───────────────────────
  console.log("📋 [7] Callback — Successful Payment");
  const successCallback = {
    Body: {
      stkCallback: {
        MerchantRequestID:  "MERCHANT-001",
        CheckoutRequestID:  "ws_CO_TEST_001",
        ResultCode:         0,
        ResultDesc:         "The service request is processed successfully.",
        CallbackMetadata: {
          Item: [
            { Name: "Amount",              Value: 200 },
            { Name: "MpesaReceiptNumber",  Value: "QWE123XYZ" },
            { Name: "PhoneNumber",         Value: 254712345678 },
          ],
        },
      },
    },
  };
  const r7 = await request("POST", "/callback", successCallback);
  assert("Returns 200",         r7.status === 200);
  assert("ResultCode = 0",      r7.data.ResultCode === 0);
  assert("ResultDesc Accepted", r7.data.ResultDesc === "Accepted");
  console.log();

  // ── 8. Callback — Cancelled/failed payload ───────────────
  console.log("📋 [8] Callback — Cancelled Payment");
  const cancelCallback = {
    Body: {
      stkCallback: {
        MerchantRequestID: "MERCHANT-002",
        CheckoutRequestID: "ws_CO_TEST_002",
        ResultCode:        1032,
        ResultDesc:        "Request cancelled by user",
      },
    },
  };
  const r8 = await request("POST", "/callback", cancelCallback);
  assert("Returns 200 even on cancel", r8.status === 200);
  assert("ResultCode = 0 (accepted)",  r8.data.ResultCode === 0);
  console.log();

  // ── 9. Callback — Bad format ────────────────────────────
  console.log("📋 [9] Callback — Malformed Payload");
  const r9 = await request("POST", "/callback", { garbage: true });
  assert("Returns 400 for bad format", r9.status === 400);
  console.log();

  // ── 10. STK Push — Daraja (real sandbox credentials) ───
  console.log("📋 [10] STK Push — Full Daraja Sandbox Test");
  console.log("  ℹ️  Using Safaricom sandbox test phone: 254708374149");
  const r10 = await request("POST", "/stkpush", {
    phone:    "254708374149",   // Safaricom's official sandbox test number
    amount:   1,               // minimum amount
    merchant: "Test Business",
    paybill:  "174379",        // sandbox shortcode (Paybill, not Till)
    account:  "TEST001",
    description: "Sandbox test payment",
  });
  if (r10.status === 200 && r10.data.success) {
    console.log("  ✅ STK Push SUCCEEDED!");
    console.log(`  ✅ Reference:         ${r10.data.reference}`);
    console.log(`  ✅ CheckoutRequestID: ${r10.data.checkoutRequestID}`);
    passed++;
  } else {
    console.log(`  ❌ STK Push returned ${r10.status}: ${r10.data?.details || r10.data?.error}`);
    failed++;
  }
  console.log();

  // ── Summary ─────────────────────────────────────────────
  console.log("═══════════════════════════════════════════");
  console.log(`  Results: ${passed} passed  |  ${failed} failed`);
  console.log("═══════════════════════════════════════════\n");

  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("\n💥 Test runner error:", err.message);
  console.error("   Is the backend server running? npm run dev in /backend\n");
  process.exit(1);
});
