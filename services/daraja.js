/**
 * daraja.js
 * Safaricom Daraja API service
 * Handles: OAuth token, password generation, STK Push
 *
 * STK Push field reference:
 *   BusinessShortCode — the shortcode that INITIATES the request (your registered shortcode)
 *   PartyB            — the shortcode that RECEIVES the money (till / paybill / pochi)
 *   Password          — base64(BusinessShortCode + Passkey + Timestamp)
 *
 * For the customer's phone to show the correct merchant name and till number,
 * PartyB MUST be the actual till or paybill number — even in sandbox.
 */

const axios = require("axios");
require("dotenv").config();
const { getTimestamp } = require("../utils/helpers");

const SANDBOX_BASE = "https://sandbox.safaricom.co.ke";
const PRODUCTION_BASE = "https://api.safaricom.co.ke";
const BASE_URL = process.env.DARAJA_ENV === "production" ? PRODUCTION_BASE : SANDBOX_BASE;

async function getAccessToken() {
  const { CONSUMER_KEY, CONSUMER_SECRET } = process.env;
  if (!CONSUMER_KEY || !CONSUMER_SECRET) {
    throw new Error("Missing CONSUMER_KEY or CONSUMER_SECRET in .env");
  }
  const auth = Buffer.from(`${CONSUMER_KEY}:${CONSUMER_SECRET}`).toString("base64");
  const response = await axios.get(
    `${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${auth}` } }
  );
  return response.data.access_token;
}

function generatePassword(shortcode, passkey, timestamp) {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");
}

/**
 * Initiate STK Push
 * @param {object} params
 * @param {string} params.phone        - Customer phone (254XXXXXXXXX)
 * @param {number} params.amount       - Amount in KES (integer)
 * @param {string} params.reference    - Account reference / order ID
 * @param {string} params.description  - Transaction description shown on phone
 * @param {string} [params.till]       - Till Number (Buy Goods)
 * @param {string} [params.paybill]    - Paybill Number
 * @param {string} [params.account]    - Account number (Paybill)
 * @param {string} [params.merchant]   - Merchant name for logging
 */
async function initiateStkPush({ phone, amount, reference, description, till, paybill, account, merchant }) {
  const token = await getAccessToken();
  const timestamp = getTimestamp();
  const passkey = process.env.PASSKEY;
  const isSandbox = process.env.DARAJA_ENV !== "production";

  // BusinessShortCode: the shortcode registered with Daraja (initiator)
  // In sandbox this is always 174379.
  // In production this is your own registered shortcode.
  const businessShortCode = process.env.BUSINESS_SHORTCODE;

  // PartyB:
  //   SANDBOX — must always be 174379 (the sandbox test shortcode).
  //             Safaricom sandbox rejects any other value.
  //   PRODUCTION — use the actual till or paybill number so the correct
  //                merchant name shows on the customer's phone.
  const partyB = isSandbox
    ? businessShortCode
    : (till || paybill || businessShortCode);

  // Password is always generated with BusinessShortCode (the initiator shortcode)
  const password = generatePassword(businessShortCode, passkey, timestamp);

  // TransactionType:
  //   CustomerBuyGoodsOnline  → Till Number (Buy Goods) — production only
  //   CustomerPayBillOnline   → Paybill / Pochi / sandbox (always)
  const transactionType = (!isSandbox && till && !paybill)
    ? "CustomerBuyGoodsOnline"
    : "CustomerPayBillOnline";

  // AccountReference must be ≤12 chars — Daraja rejects longer values
  const rawRef = account || reference || "Payment";
  const accountReference = rawRef.substring(0, 12);

  // TransactionDesc max 13 chars
  const transactionDesc = (description || `Pay ${merchant || partyB}`).substring(0, 13);

  const payload = {
    BusinessShortCode: businessShortCode,
    Password: password,
    Timestamp: timestamp,
    TransactionType: transactionType,
    Amount: Math.round(amount),
    PartyA: phone,
    PartyB: partyB,
    PhoneNumber: phone,
    CallBackURL: process.env.CALLBACK_URL,
    AccountReference: accountReference,
    TransactionDesc: transactionDesc,
  };

  console.log(`[Daraja] STK Push | PartyB: ${partyB} | Type: ${transactionType} | Amount: ${amount} | Phone: ${phone}`);

  let response;
  try {
    response = await axios.post(
      `${BASE_URL}/mpesa/stkpush/v1/processrequest`,
      payload,
      { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const darajaError =
      err.response?.data?.errorMessage ||
      err.response?.data?.ResultDesc ||
      err.message;
    console.error("[Daraja] STK Push failed:", darajaError, err.response?.data);
    throw new Error(`Daraja error: ${darajaError}`);
  }

  return response.data;
}

module.exports = { getAccessToken, generatePassword, initiateStkPush };
