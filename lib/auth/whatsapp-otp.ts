import "server-only";
import { databaseMode, runtimeRepositoryFor } from "@/lib/data/repository";
import { PostgresMessagingRepository } from "@/lib/data/postgres-messaging-repository";
import { sendingAccessToken } from "@/lib/whatsapp/runtime-account";
import { listBusinessTemplates } from "@/lib/templates/repository";
import { authenticationTemplatePayload, chooseWhatsAppOtpSender, sharedSenderBusinessId, withSharedSender, type WhatsAppOtpSender, type WhatsAppOtpUnavailable } from "./whatsapp-otp-model";

export { authenticationTemplatePayload, type WhatsAppOtpSender } from "./whatsapp-otp-model";

export class WhatsAppOtpUnavailableError extends Error {
  constructor(public reason: WhatsAppOtpUnavailable) { super(reason); }
}

async function ownSender(businessId: string) {
  const repository = await runtimeRepositoryFor();
  const [business, account, templates] = await Promise.all([
    repository.getBusiness(businessId), repository.getWhatsAppAccount(businessId), listBusinessTemplates(businessId).catch(() => []),
  ]);
  return chooseWhatsAppOtpSender(businessId, business, account, templates);
}

/** The sender for a business's sign-in codes: its own connected number and approved Authentication
 * template; otherwise, for an active business, the shared sender (WHATSAPP_OTP_SHARED_SENDER_BUSINESS). */
export async function whatsappOtpSender(businessId: string): Promise<WhatsAppOtpSender> {
  const own = await ownSender(businessId);
  const sharedId = typeof own === "string" && own !== "BUSINESS_INACTIVE" ? sharedSenderBusinessId() : null;
  const sender = withSharedSender(businessId, own, sharedId && sharedId !== businessId ? await ownSender(sharedId) : null);
  if (typeof sender === "string") throw new WhatsAppOtpUnavailableError(sender);
  return sender;
}

/** Sends the code from the business's own number. The code is never logged; only Meta's status is. */
export async function deliverWhatsAppOtp(sender: WhatsAppOtpSender, phone: string, code: string): Promise<void> {
  // sendingAccessToken re-checks that this number is the business's own active account.
  const token = await sendingAccessToken(sender.phoneNumberId);
  const response = await fetch(`https://graph.facebook.com/v26.0/${encodeURIComponent(sender.phoneNumberId)}/messages`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(authenticationTemplatePayload(phone, code, sender.template)),
  });
  const result = await response.json().catch(() => null) as { messages?: { id?: string }[]; error?: { code?: unknown } } | null;
  if (!response.ok || !result?.messages?.[0]?.id) {
    console.error("[WHATSAPP_OTP_SEND_FAILED]", { status: response.status, metaError: typeof result?.error?.code === "number" ? result.error.code : null });
    throw new Error("WHATSAPP_OTP_SEND_FAILED");
  }
  const messageId = String(result.messages[0].id);
  console.info("[WHATSAPP_OTP_SENT]", { messageId, status: "sent" });
  // Message Status shows the send and its delivery receipts; the code itself is never stored.
  if (["postgres", "dual-write"].includes(databaseMode()))
    await new PostgresMessagingRepository().storeSignInCodeMessage(sender.businessId, { messageId, phone, template: sender.template.name })
      .catch(() => console.error("[WHATSAPP_OTP_RECORD_FAILED]", { messageId }));
}
