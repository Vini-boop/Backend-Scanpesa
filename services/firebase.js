/**
 * firebase.js
 * Firebase Admin SDK — Firestore for payments, merchants, transactions.
 * Falls back to in-memory store when Firebase is not configured (local dev/testing).
 */

const admin = require("firebase-admin");
const path = require("path");
const crypto = require("crypto");
require("dotenv").config();

let db;

// ── In-memory fallback stores (used when Firebase is not configured) ──
const _mem = {
  payments: {},
  merchants: {},
  verifications: {},
};

function isFirebaseConfigured() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return true;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    try { require.resolve(path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)); return true; }
    catch { return false; }
  }
  return false;
}

function initFirebase() {
  if (admin.apps.length > 0) { db = admin.firestore(); return; }
  if (!isFirebaseConfigured()) {
    console.warn("⚠️  Firebase not configured — using in-memory store (data lost on restart)");
    return;
  }
  let credential;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    credential = admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
  } else {
    credential = admin.credential.cert(require(path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)));
  }
  admin.initializeApp({ credential });
  db = admin.firestore();
  console.log("✅ Firebase Admin initialized");
}

function getDb() {
  if (!db) initFirebase();
  return db;
}

// ── Payments ───────────────────────────────────────────────

async function createPendingPayment({ reference, merchant, merchantId, phone, amount, till, paybill, account, checkoutRequestID, merchantRequestID }) {
  const database = getDb();
  if (!database) {
    _mem.payments[reference] = { reference, merchant: merchant || "Unknown", merchantId: merchantId || null, phone, amount, till: till || null, paybill: paybill || null, account: account || null, status: "pending", checkoutRequestID, merchantRequestID, receipt: null, createdAt: Date.now() };
    console.log(`✅ [mem] Pending payment saved: ${reference}`);
    return;
  }
  await database.collection("payments").doc(reference).set({
    reference, merchant: merchant || "Unknown Merchant", merchantId: merchantId || null,
    phone, amount, till: till || null, paybill: paybill || null, account: account || null,
    status: "pending", checkoutRequestID, merchantRequestID, receipt: null,
    createdAt: admin.firestore.FieldValue.serverTimestamp(), paidAt: null,
  });
  console.log(`✅ Pending payment saved: ${reference}`);
}

async function updatePaymentStatus({ checkoutRequestID, resultCode, receipt, phone, amount }) {
  const database = getDb();
  const status = resultCode === 0 ? "paid" : "failed";

  if (!database) {
    const ref = Object.keys(_mem.payments).find(k => _mem.payments[k].checkoutRequestID === checkoutRequestID);
    if (ref) {
      _mem.payments[ref] = { ..._mem.payments[ref], status, receipt: receipt || null };
      console.log(`✅ [mem] Payment ${ref} updated to: ${status}`);
      return { reference: ref, status };
    }
    return null;
  }

  const snapshot = await database.collection("payments").where("checkoutRequestID", "==", checkoutRequestID).limit(1).get();
  if (snapshot.empty) { console.warn(`⚠️  No payment found for checkoutRequestID: ${checkoutRequestID}`); return null; }

  const docRef = snapshot.docs[0].ref;
  const reference = snapshot.docs[0].id;
  await docRef.update({ status, receipt: receipt || null, paidAt: status === "paid" ? admin.firestore.FieldValue.serverTimestamp() : null });
  console.log(`✅ Payment ${reference} updated to: ${status}`);
  return { reference, status };
}

// ── Merchants ──────────────────────────────────────────────

async function createMerchant(data) {
  const database = getDb();
  const merchantId = crypto.randomBytes(8).toString("hex");

  if (!database) {
    _mem.merchants[merchantId] = { ...data, merchantId, verified: false, status: "pending", createdAt: Date.now() };
    console.log(`✅ [mem] Merchant created: ${merchantId}`);
    return merchantId;
  }

  const ref = database.collection("merchants").doc();
  await ref.set({ ...data, merchantId: ref.id, verified: false, status: "pending", createdAt: admin.firestore.FieldValue.serverTimestamp() });
  return ref.id;
}

async function getMerchantByAccount(accountId) {
  const database = getDb();

  if (!database) {
    const found = Object.values(_mem.merchants).find(
      m => m.accountId === String(accountId) && m.verified === true && m.status === "active"
    );
    return found || null;
  }

  const snap = await database.collection("merchants")
    .where("accountId", "==", String(accountId))
    .where("verified", "==", true)
    .where("status", "==", "active")
    .limit(1).get();
  if (snap.empty) return null;
  return { id: snap.docs[0].id, ...snap.docs[0].data() };
}

async function getMerchantById(merchantId) {
  const database = getDb();

  if (!database) {
    return _mem.merchants[merchantId] || null;
  }

  const doc = await database.collection("merchants").doc(merchantId).get();
  if (!doc.exists) return null;
  return { id: doc.id, ...doc.data() };
}

async function updateMerchant(merchantId, data) {
  const database = getDb();

  if (!database) {
    if (!_mem.merchants[merchantId]) throw new Error("Merchant not found");
    _mem.merchants[merchantId] = { ..._mem.merchants[merchantId], ...data, updatedAt: Date.now() };
    console.log(`✅ [mem] Merchant ${merchantId} updated`);
    return;
  }

  await database.collection("merchants").doc(merchantId).update({ ...data, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
}

// ── Verification codes ─────────────────────────────────────

async function saveVerificationCode(merchantId, code) {
  const database = getDb();
  const record = { merchantId, code: String(code), createdAt: Date.now(), expiresAt: Date.now() + 30 * 60 * 1000, used: false };

  if (!database) {
    _mem.verifications[merchantId] = record;
    return;
  }

  await database.collection("verifications").doc(merchantId).set({
    ...record,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

async function getVerificationCode(merchantId) {
  const database = getDb();

  if (!database) {
    return _mem.verifications[merchantId] || null;
  }

  const doc = await database.collection("verifications").doc(merchantId).get();
  if (!doc.exists) return null;
  return doc.data();
}

async function markVerificationUsed(merchantId) {
  const database = getDb();

  if (!database) {
    if (_mem.verifications[merchantId]) _mem.verifications[merchantId].used = true;
    return;
  }

  await database.collection("verifications").doc(merchantId).update({ used: true });
}

module.exports = {
  createPendingPayment,
  updatePaymentStatus,
  createMerchant,
  getMerchantByAccount,
  getMerchantById,
  updateMerchant,
  saveVerificationCode,
  getVerificationCode,
  markVerificationUsed,
};
