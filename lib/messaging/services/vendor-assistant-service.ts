import { normalizeIncomingMessage, type IncomingWhatsAppMessage } from "@/lib/messaging/incoming";
import { platformBusiness } from "@/lib/messaging/platform-business";
import type { TanyVertical } from "@/lib/messaging/types";
import { vendorAutoReplyFrom, vendorReply } from "@/lib/messaging/vendor-assistant";
import { sendWhatsAppMessage } from "@/lib/messaging/whatsapp";
import { claimIncomingMessage, hasStoredReply, markMessageFailed, markMessageProcessed, storeOutgoingMessage } from "@/lib/messaging/services/message-service";

// Messages keep the sender's own label. It is not a product, so product reports never count it.
const vertical = platformBusiness.vertical as unknown as TanyVertical;
/** A vendor may paste a sign-in code; it is never stored. */
const withoutCodes = (text: string) => text.replace(/(?<!\d)\d{6}(?!\d)/g, "[code]");

/** Answers a message sent to Tany's own number. No shop flow, account linking, automation or customer record. */
export async function answerVendorMessage(business: { id: string; whatsappPhoneNumberId: string; settings?: Record<string, unknown> }, message: IncomingWhatsAppMessage, request?: Request) {
  const { from, id: messageId, type } = message;
  if (!from || !messageId || !type) throw new Error("Incoming message is missing from, id or type");
  // A reaction or a WhatsApp system notice is not a question.
  if (type === "reaction" || type === "system") return { success: true, skipped: "no_reply_needed" };
  const input = normalizeIncomingMessage(message);
  const claim = await claimIncomingMessage({
    businessId: business.id, vertical, customerPhone: from, messageId, type, text: withoutCodes(input.text),
    whatsappTimestamp: message.timestamp ?? null, rawMessageType: type,
    ...(input.selectionId === undefined ? {} : { selectionId: input.selectionId, selectionTitle: input.selectionTitle }),
  }, request);
  if (!claim) return { success: true, skipped: "duplicate_message" };
  try {
    const reply = vendorReply(input, vendorAutoReplyFrom(business.settings?.vendorAutoReply));
    if (!(await hasStoredReply(messageId, business.id, request))) {
      const sent = await sendWhatsAppMessage({ phoneNumberId: business.whatsappPhoneNumberId, to: from, reply });
      await storeOutgoingMessage({
        request, incomingMessageId: messageId, businessId: business.id, vertical, customerPhone: from,
        messageId: sent?.messages?.[0]?.id ?? `reply:${messageId}`, type: reply.type === "text" ? "text" : "interactive",
        text: reply.body, body: reply.body, replyType: reply.type, whatsappTimestamp: null,
      });
    }
    await markMessageProcessed(claim);
    return { success: true, businessId: business.id, replyType: reply.type };
  } catch (error) {
    await markMessageFailed(claim, error);
    throw error;
  }
}
