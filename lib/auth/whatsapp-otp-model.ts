/** Pure parts of WhatsApp OTP sign-in, safe to test without a database or Meta. */
/** `businessId` owns the sending number; `shared` marks the shared sender used for another business. */
export type WhatsAppOtpSender = { businessId: string; phoneNumberId: string; template: { name: string; language: string }; shared?: true };

export const whatsappOtpTtlMs = 5 * 60_000;
export const whatsappOtpResendCooldownMs = 60_000;

/** Meta's send format for an Authentication template: the code fills the body variable and the
 * copy-code button (Meta requires both). */
export function authenticationTemplatePayload(phone: string, code: string, template: WhatsAppOtpSender["template"]) {
  if (!/^\d{6}$/.test(code)) throw new Error("A sign-in code has six digits.");
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: phone.replace(/^\+/, ""),
    type: "template",
    template: {
      name: template.name,
      language: { code: template.language },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    },
  };
}

export type WhatsAppOtpUnavailable = "BUSINESS_INACTIVE" | "NOT_CONNECTED" | "NO_AUTH_TEMPLATE";

/** A business's own sender for sign-in codes: its connected number with one of its approved
 * Authentication templates. (See withSharedSender for businesses without one.) */
export function chooseWhatsAppOtpSender(
  businessId: string,
  business: { active: boolean; whatsappPhoneNumberId: string } | null,
  account: { businessId: string; status: string; phoneNumberId: string } | null,
  templates: { name: string; language: string; status: string; storedCategory: string }[],
): WhatsAppOtpSender | WhatsAppOtpUnavailable {
  if (!business?.active) return "BUSINESS_INACTIVE";
  const phoneNumberId = business.whatsappPhoneNumberId;
  if (!phoneNumberId || account?.businessId !== businessId || account.status !== "connected" || account.phoneNumberId !== phoneNumberId) return "NOT_CONNECTED";
  const template = templates.find(candidate => candidate.status === "approved" && candidate.storedCategory === "authentication");
  return template ? { businessId, phoneNumberId, template: { name: template.name, language: template.language } } : "NO_AUTH_TEMPLATE";
}

/** WHATSAPP_OTP_SHARED_SENDER_BUSINESS: the business (e.g. test-retail) whose number and approved
 * Authentication template send codes for active businesses that have no sender of their own. */
export function sharedSenderBusinessId(env: Record<string, string | undefined> = process.env) {
  const id = env.WHATSAPP_OTP_SHARED_SENDER_BUSINESS?.trim() ?? "";
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length <= 80 ? id : null;
}

/** A business's own sender always wins. An active business without one (not connected, or no approved
 * Authentication template) uses the shared sender when it is ready. An inactive business gets nothing. */
export function withSharedSender(
  businessId: string,
  own: WhatsAppOtpSender | WhatsAppOtpUnavailable,
  shared: WhatsAppOtpSender | WhatsAppOtpUnavailable | null,
): WhatsAppOtpSender | WhatsAppOtpUnavailable {
  if (typeof own !== "string" || own === "BUSINESS_INACTIVE" || !shared || typeof shared === "string" || shared.businessId === businessId) return own;
  return { ...shared, shared: true };
}

/** Seconds a caller must wait before another code for the same business and phone, or 0. */
export function resendWaitSeconds(lastSentAt: Date | string | null | undefined, now = Date.now()) {
  if (!lastSentAt) return 0;
  const wait = new Date(lastSentAt).getTime() + whatsappOtpResendCooldownMs - now;
  return wait > 0 ? Math.ceil(wait / 1000) : 0;
}
