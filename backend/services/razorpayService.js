/**
 * ============================================================================
 * SERVICE: RAZORPAY ONLINE PAYMENTS (razorpayService.js)
 * ============================================================================
 * Inert until RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET are set in the environment.
 * Mirrors the "optional until configured" pattern used elsewhere (e.g. the
 * WhatsApp OTP template / cloudReady() checks in messagingService.js).
 */

import crypto from 'crypto';

let client = null;

const keyId = () => (process.env.RAZORPAY_KEY_ID || '').trim();
const keySecret = () => (process.env.RAZORPAY_KEY_SECRET || '').trim();

export const isRazorpayConfigured = () => Boolean(keyId() && keySecret());

/** Public key id, safe to hand to the frontend checkout widget. '' when not configured. */
export const razorpayPublicKey = () => (isRazorpayConfigured() ? keyId() : '');

async function getClient() {
  if (!isRazorpayConfigured()) return null;
  if (client) return client;
  const { default: Razorpay } = await import('razorpay');
  client = new Razorpay({ key_id: keyId(), key_secret: keySecret() });
  return client;
}

/**
 * Creates a Razorpay order for a fee payment.
 * @param amountRupees whole rupees (>= 1)
 * @param receiptId    a short reference string, e.g. the admissionNo
 * @returns the Razorpay order object ({ id, amount, currency, ... })
 */
export async function createOrder(amountRupees, receiptId) {
  const rp = await getClient();
  if (!rp) throw new Error('Razorpay is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to enable online payments.');
  const amount = Math.round(Number(amountRupees) * 100); // paise
  if (!Number.isFinite(amount) || amount < 100) throw new Error('Invalid amount for online payment.');
  return rp.orders.create({
    amount,
    currency: 'INR',
    receipt: String(receiptId || '').slice(0, 40),
    payment_capture: 1
  });
}

/**
 * Fetches a captured payment from Razorpay — the authoritative source for what was
 * actually paid (never trust a client-supplied amount when recording the payment).
 * @returns { amountRupees, orderId, status } or null if not found/configured.
 */
export async function fetchPayment(paymentId) {
  const rp = await getClient();
  if (!rp || !paymentId) return null;
  const p = await rp.payments.fetch(paymentId);
  return { amountRupees: Math.round(Number(p.amount || 0)) / 100, orderId: p.order_id, status: p.status };
}

/**
 * Fetches an order, to check which admission it was created for (its receipt is the admissionNo).
 * @returns { receipt, status } or null if not found/configured.
 */
export async function fetchOrder(orderId) {
  const rp = await getClient();
  if (!rp || !orderId) return null;
  const o = await rp.orders.fetch(orderId);
  return { receipt: o.receipt || '', status: o.status };
}

/**
 * Verifies the HMAC-SHA256 signature Razorpay's checkout returns on success.
 * @returns true if the payment is genuinely from Razorpay for this order.
 */
export function verifyPaymentSignature({ orderId, paymentId, signature }) {
  if (!isRazorpayConfigured() || !orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac('sha256', keySecret())
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}
