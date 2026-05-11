/**
 * firebase.js
 * Firebase Admin SDK service — Firestore writes & reads
 */

const admin = require("firebase-admin");
const path = require("path");
require("dotenv").config();

// ── Initialize Firebase Admin ──────────────────────────────
let db;

function isFirebaseConfigured() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return true;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const absPath = path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH);
    try {
      require.resolve(absPath);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function initFirebase() {
  if (admin.apps.length > 0) return; // already initialized

  if (!isFirebaseConfigured()) {
    console.warn("⚠️  Firebase not configured — skipping DB write (add credentials to .env)");
    return;
  }

  let credential;

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    credential = admin.credential.cert(serviceAccount);
  } else {
    const serviceAccount = require(
      path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
    );
    credential = admin.credential.cert(serviceAccount);
  }

  admin.initializeApp({ credential });
  db = admin.firestore();
  console.log("✅ Firebase Admin initialized");
}

// ── Create Pending Payment Record ──────────────────────────
async function createPendingPayment({
  reference,
  merchant,
  phone,
  amount,
  till,
  paybill,
  account,
  checkoutRequestID,
  merchantRequestID,
}) {
  initFirebase();
  if (!db) {
    console.warn("⚠️  Skipping Firestore write — Firebase not configured");
    return;
  }
  await db
    .collection("payments")
    .doc(reference)
    .set({
      reference,
      merchant: merchant || "Unknown Merchant",
      phone,
      amount,
      till: till || null,
      paybill: paybill || null,
      account: account || null,
      status: "pending",
      checkoutRequestID,
      merchantRequestID,
      receipt: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      paidAt: null,
    });
  console.log(`✅ Pending payment saved: ${reference}`);
}

// ── Update Payment on Callback ─────────────────────────────
async function updatePaymentStatus({
  checkoutRequestID,
  resultCode,
  receipt,
  phone,
  amount,
}) {
  initFirebase();
  if (!db) {
    console.warn("⚠️  Skipping Firestore update — Firebase not configured");
    return null;
  }

  const snapshot = await db
    .collection("payments")
    .where("checkoutRequestID", "==", checkoutRequestID)
    .limit(1)
    .get();

  if (snapshot.empty) {
    console.warn(`⚠️  No payment found for checkoutRequestID: ${checkoutRequestID}`);
    return null;
  }

  const docRef = snapshot.docs[0].ref;
  const reference = snapshot.docs[0].id;
  const status = resultCode === 0 ? "paid" : "failed";

  await docRef.update({
    status,
    receipt: receipt || null,
    paidAt: status === "paid" ? admin.firestore.FieldValue.serverTimestamp() : null,
  });

  console.log(`✅ Payment ${reference} updated to: ${status}`);
  return { reference, status };
}

module.exports = { createPendingPayment, updatePaymentStatus };
