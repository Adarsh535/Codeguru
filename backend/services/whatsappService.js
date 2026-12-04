/**
 * ============================================================================
 * SERVICE: WHATSAPP CLOUD API (whatsappService.js)
 * ============================================================================
 * Sends WhatsApp template messages through Meta's Cloud API.
 *
 * Env:
 *   WA_TOKEN               System User access token (never commit it)
 *   WA_PHONE_NUMBER_ID     Sender phone number ID (WhatsApp Manager → API Setup)
 *   WA_API_VERSION         e.g. v25.0
 *   WA_OTP_TEMPLATE        Approved AUTHENTICATION template name, e.g. codeguru_otp
 *   WA_OTP_TEMPLATE_LANG   Template language code, e.g. en / en_US / hi (default en)
 *   WA_OTP_COPY_BUTTON     'false' if the template has no "Copy code" button (default true)
 */

const GRAPH_BASE = 'https://graph.facebook.com';

const config = () => ({
  token: (process.env.WA_TOKEN || '').trim(),
  phoneNumberId: (process.env.WA_PHONE_NUMBER_ID || '').trim(),
  version: (process.env.WA_API_VERSION || 'v25.0').trim(),
  otpTemplate: (process.env.WA_OTP_TEMPLATE || '').trim(),
  otpLang: (process.env.WA_OTP_TEMPLATE_LANG || 'en').trim(),
  otpCopyButton: (process.env.WA_OTP_COPY_BUTTON || 'true').trim().toLowerCase() !== 'false'
});

/** 10-digit Indian mobile → 91XXXXXXXXXX (WhatsApp wants country code, no +) */
export const toWhatsAppNumber = (phone) => {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  const ten = digits.slice(-10);
  return ten.length === 10 ? `91${ten}` : '';
};

export const isWhatsAppConfigured = () => {
  const c = config();
  return Boolean(c.token && c.phoneNumberId);
};

export const isOtpTemplateConfigured = () => isWhatsAppConfigured() && Boolean(config().otpTemplate);

/**
 * Low-level: send any approved template.
 * @returns {Promise<{success: boolean, messageId?: string, error?: string, code?: number}>}
 */
export async function sendTemplate(phone, templateName, languageCode, components = []) {
  const c = config();
  const to = toWhatsAppNumber(phone);
  if (!c.token || !c.phoneNumberId) return { success: false, error: 'WhatsApp is not configured' };
  if (!to) return { success: false, error: 'Invalid phone number' };
  if (!templateName) return { success: false, error: 'Template name missing' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${GRAPH_BASE}/${c.version}/${c.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${c.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'template',
        template: {
          name: templateName,
          language: { code: languageCode || 'en' },
          ...(components.length ? { components } : {})
        }
      }),
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      const err = data.error || {};
      // Never log the token; Meta's error message is safe to log
      console.error(`[WhatsApp] send failed (${res.status}) code=${err.code} ${err.message || ''}`);
      return { success: false, error: err.message || `HTTP ${res.status}`, code: err.code };
    }
    return { success: true, messageId: data.messages?.[0]?.id };
  } catch (error) {
    console.error('[WhatsApp] request error:', error.name === 'AbortError' ? 'timeout' : error.message);
    return { success: false, error: error.name === 'AbortError' ? 'timeout' : error.message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send a login OTP using the approved AUTHENTICATION template.
 * In local development (NODE_ENV !== 'production') without WhatsApp/template
 * configured, the code is printed to the server console instead.
 */
export async function sendOtpMessage(phone, code) {
  const c = config();
  if (!isOtpTemplateConfigured()) {
    if (process.env.NODE_ENV !== 'production') {
      console.log(`\n[WhatsApp DEV] OTP for ${toWhatsAppNumber(phone)} is ${code} (WhatsApp OTP template not configured)\n`);
      return { success: true, dev: true };
    }
    return { success: false, error: 'WhatsApp OTP template is not configured' };
  }

  const components = [
    { type: 'body', parameters: [{ type: 'text', text: String(code) }] }
  ];
  if (c.otpCopyButton) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: String(code) }]
    });
  }
  return sendTemplate(phone, c.otpTemplate, c.otpLang, components);
}
