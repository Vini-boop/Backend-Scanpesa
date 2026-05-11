/**
 * push-test.js
 * Live STK Push test to a real phone number
 *
 * Usage:
 *   node push-test.js 0712345678 200
 *   node push-test.js 254712345678 500
 *
 * Arguments:
 *   1: Phone number (Kenyan — any format)
 *   2: Amount in KES (default: 1)
 */

require("dotenv").config();
const { initiateStkPush } = require("./services/daraja");
const { sanitizePhone }   = require("./utils/helpers");

const rawPhone = process.argv[2];
const amount   = Number(process.argv[3]) || 1;

if (!rawPhone) {
  console.error("\n❌ Usage: node push-test.js <phone> [amount]");
  console.error("   Example: node push-test.js 0712345678 100\n");
  process.exit(1);
}

// ── Sanitize phone ─────────────────────────────────────────
let phone;
try {
  phone = sanitizePhone(rawPhone);
} catch (err) {
  console.error(`\n❌ Invalid phone number: ${err.message}\n`);
  process.exit(1);
}

async function run() {
  console.log("\n╔══════════════════════════════════════════╗");
  console.log("║     M-Pesa STK Push — Live Test          ║");
  console.log("╚══════════════════════════════════════════╝\n");
  console.log(`📱 Phone:       ${phone}`);
  console.log(`💰 Amount:      KES ${amount}`);
  console.log(`🌍 Environment: ${process.env.DARAJA_ENV || "sandbox"}`);
  console.log(`📩 Callback:    ${process.env.CALLBACK_URL}`);
  console.log("\n⏳ Sending STK Push to Safaricom...\n");

  try {
    const result = await initiateStkPush({
      phone,
      amount,
      reference:   "PUSH_TEST_001",
      description: "STK Push Live Test",
      paybill:     process.env.BUSINESS_SHORTCODE || "174379",
      account:     "TEST",
    });

    if (result.ResponseCode === "0") {
      console.log("✅ STK Push sent successfully!\n");
      console.log("┌──────────────────────────────────────────┐");
      console.log(`│ ResponseCode:       ${result.ResponseCode.padEnd(22)}│`);
      console.log(`│ ResponseDesc:       ${(result.ResponseDescription || "").slice(0, 22).padEnd(22)}│`);
      console.log(`│ MerchantRequestID:  ${(result.MerchantRequestID || "").slice(0, 22).padEnd(22)}│`);
      console.log(`│ CheckoutRequestID:  ${(result.CheckoutRequestID || "").slice(0, 22).padEnd(22)}│`);
      console.log(`│ CustomerMessage:    ${(result.CustomerMessage || "").slice(0, 22).padEnd(22)}│`);
      console.log("└──────────────────────────────────────────┘");
      console.log("\n📲 Check your phone — M-Pesa PIN prompt should appear now!");
      console.log("📩 Payment result will be sent to your callback URL.\n");
    } else {
      console.error("\n❌ STK Push failed:");
      console.error(JSON.stringify(result, null, 2));
    }
  } catch (err) {
    console.error("\n❌ Error:", err.message);

    if (err.message.includes("Invalid credentials")) {
      console.error("   → Check CONSUMER_KEY and CONSUMER_SECRET in .env");
    } else if (err.message.includes("404")) {
      console.error("   → Check DARAJA_ENV (sandbox vs production)");
    } else if (err.message.includes("400")) {
      console.error("   → Possible issues:");
      console.error("     • Wrong BUSINESS_SHORTCODE");
      console.error("     • Wrong PASSKEY");
      console.error("     • Phone number not valid for sandbox");
    }
    console.log();
    process.exit(1);
  }
}

run();
