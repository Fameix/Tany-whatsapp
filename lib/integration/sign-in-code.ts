import "server-only";
import { objectInput, stringInput, AdminValidationError } from "@/lib/admin/validation";
import { deliverWhatsAppOtp, whatsappOtpSender, WhatsAppOtpUnavailableError } from "@/lib/auth/whatsapp-otp";
import { signInCodeDeliveries } from "@/lib/data/sign-in-code-deliveries";
import { IntegrationError } from "@/lib/integration/http";
import { getSenderNumber } from "@/lib/whatsapp/business-profile";

type Deps = { sender?: typeof whatsappOtpSender; deliver?: typeof deliverWhatsAppOtp };

/** Delivers a code the main app made and will check itself, from this business's own number with its approved
 * Authentication template, or from the shared sender when it has none (lib/auth/whatsapp-otp). The caller limits how often a number can ask. The code is never stored or logged. */
export async function sendSignInCode(businessId: string, input: unknown, deps: Deps = {}) {
  const value = objectInput(input, ["phone", "code"]);
  const phone = stringInput(value.phone, "phone", 16);
  const code = stringInput(value.code, "code", 6);
  if (!/^\+91[6-9]\d{9}$/.test(phone)) throw new AdminValidationError({ phone: "Use an Indian mobile number with +91." });
  if (!/^\d{6}$/.test(code)) throw new AdminValidationError({ code: "Use a six-digit code." });
  const sender = await (deps.sender ?? whatsappOtpSender)(businessId).catch((error: unknown) => {
    // BUSINESS_INACTIVE, NOT_CONNECTED or NO_AUTH_TEMPLATE: what to fix, with nothing private in it.
    if (error instanceof WhatsAppOtpUnavailableError) throw new IntegrationError(409, error.reason);
    throw error;
  });
  await (deps.deliver ?? deliverWhatsAppOtp)(sender, phone, code).catch(() => { throw new IntegrationError(502, "SEND_FAILED"); });
  return { sent: true };
}

type StatusDeps = { sender?: typeof whatsappOtpSender; number?: typeof getSenderNumber; deliveries?: typeof signInCodeDeliveries };

/** The sender for this business's codes. Counts only: no recipient, message id or code. A part that can't be read is null. */
export async function signInCodeStatus(businessId: string, deps: StatusDeps = {}) {
  try {
    const sender = await (deps.sender ?? whatsappOtpSender)(businessId);
    const [number, last7Days] = await Promise.all([
      (deps.number ?? getSenderNumber)(sender.businessId).catch(() => null),
      (deps.deliveries ?? signInCodeDeliveries)(sender.businessId).catch(() => null),
    ]);
    return { ready: true, problem: null, sender: sender.businessId, template: sender.template, number, last7Days };
  } catch (error) {
    if (!(error instanceof WhatsAppOtpUnavailableError)) throw error;
    return { ready: false, problem: error.reason, sender: null, template: null, number: null, last7Days: null };
  }
}
