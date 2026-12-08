/**
 * ============================================================================
 * SERVICE: REAL SMS & OTP GATEWAY INTEGRATION (smsService.js)
 * ============================================================================
 * Handles sending real Cellular SMS notifications & OTPs to any mobile phone in India (+91).
 * Supports:
 * 1. Fast2SMS API (Fastest Indian SMS Gateway - works for all numbers without whitelist)
 * 2. 2Factor.in SMS API (Indian OTP Gateway)
 * 3. Twilio Verify & Twilio Programmable SMS API
 */

/**
 * Sends a real cellular SMS alert to the target phone number
 * @param {string} toPhone - Recipient phone number (10 digits, India)
 * @param {string} messageText - Plain text message content
 */
export const smsSendAllowed = () => process.env.NODE_ENV === 'production' || process.env.SMS_ALLOW_DEV_SEND === 'true';

export async function sendRealSMS(toPhone, messageText) {
  const cleanPhone = String(toPhone || '').replace(/[^0-9]/g, '').slice(-10);
  if (cleanPhone.length !== 10) {
    console.warn('[SMS] skipped: no valid 10-digit phone number');
    return { success: false, skipped: true, reason: 'invalid_phone' };
  }
  // Real SMS costs money and reaches real people: only from the live server
  // (or when SMS_ALLOW_DEV_SEND=true is set on purpose while testing).
  if (!smsSendAllowed()) {
    console.log(`[SMS] not sent (NODE_ENV=${process.env.NODE_ENV || 'unset'}). Would go to +91 ${cleanPhone.slice(0, 2)}******${cleanPhone.slice(-2)}`);
    return { success: false, skipped: true, reason: 'not_production' };
  }
  const fast2smsKey = process.env.FAST2SMS_API_KEY;
  const twofactorKey = process.env.TWOFACTOR_API_KEY;
  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioAuthToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioPhone = process.env.TWILIO_PHONE_NUMBER;

  console.log(`\n======================================================`);
  console.log(`📡 SENDING REAL MOBILE SMS NOTIFICATION`);
  console.log(`📱 Destination Number: +91 ${cleanPhone}`);
  console.log(`💬 Message Content:    ${messageText}`);

  // 1. Fast2SMS Gateway Integration (India - Delivers to all numbers)
  if (fast2smsKey) {
    try {
      console.log(`🚀 Dispatching SMS via Fast2SMS Quick Gateway...`);
      const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          'authorization': fast2smsKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          route: 'q',
          message: messageText,
          language: 'english',
          flash: '0',
          numbers: cleanPhone
        })
      });
      const resData = await response.json();
      console.log(`✅ Fast2SMS API Response:`, resData);
      if (resData.return === true) {
        return { success: true, provider: 'Fast2SMS', response: resData };
      }
      console.warn(`⚠️ Fast2SMS dispatch warning:`, resData.message);
    } catch (err) {
      console.error(`❌ Fast2SMS Dispatch Failed:`, err.message);
    }
  }

  // 2. 2Factor.in Gateway Integration (India)
  if (twofactorKey) {
    try {
      console.log(`🚀 Dispatching SMS via 2Factor Gateway...`);
      const url = `https://2factor.in/API/V1/${twofactorKey}/ADDON_SERVICES/SEND/PSMS`;
      const params = new URLSearchParams();
      params.append('From', 'CDGURU');
      params.append('To', cleanPhone);
      params.append('Msg', messageText);

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString()
      });
      const resData = await response.json();
      if (resData.Status === 'Success') {
        return { success: true, provider: '2Factor', response: resData };
      }
    } catch (err) {
      console.error(`❌ 2Factor Dispatch Failed:`, err.message);
    }
  }

  // 3. Twilio Gateway Integration
  if (twilioSid && twilioAuthToken && twilioPhone) {
    try {
      console.log(`🚀 Dispatching SMS via Twilio API Gateway...`);
      const authHeader = 'Basic ' + Buffer.from(`${twilioSid}:${twilioAuthToken}`).toString('base64');
      const params = new URLSearchParams();
      params.append('To', `+91${cleanPhone}`);
      params.append('From', twilioPhone);
      params.append('Body', messageText);

      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
        method: 'POST',
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString()
      });
      const resData = await response.json();
      console.log(`✅ Twilio API Response:`, resData);
      
      if (response.ok && resData.sid && !resData.code) {
        return { success: true, provider: 'Twilio', response: resData };
      }
      console.warn(`❌ Twilio SMS Error [${resData.code}]:`, resData.message);
      return { success: false, provider: 'Twilio', error: resData.message, code: resData.code };
    } catch (err) {
      console.error(`❌ Twilio Dispatch Failed:`, err.message);
      return { success: false, provider: 'Twilio', error: err.message };
    }
  }

  return { 
    success: false, 
    provider: 'None',
    message: 'SMS Gateway credentials missing or restricted in .env. To send real SMS to all mobile numbers in India, add FAST2SMS_API_KEY in backend/.env' 
  };
}
