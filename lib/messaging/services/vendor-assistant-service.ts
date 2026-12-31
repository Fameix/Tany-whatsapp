import { normalizeIncomingMessage, type IncomingWhatsAppMessage } from "@/lib/messaging/incoming";
import { platformBusiness } from "@/lib/messaging/platform-business";
import type { TanyVertical } from "@/lib/messaging/types";
import { looksLikeSignInCode, tanyAccount, tanyPayLink, tanyPhoneVerify } from "@/lib/messaging/tany-account";
import { vendorAutoReplyFrom, vendorReply } from "@/lib/messaging/vendor-assistant";
import { accountStep, payLinkReply } from "@/lib/messaging/vendor-account-replies";
import { sendWhatsAppMessage } from "@/lib/messaging/whatsapp";
import { claimIncomingMessage, hasStoredReply, markMessageFailed, markMessageProcessed, storeOutgoingMessage } from "@/lib/messaging/services/message-service";

// Messages keep the sender's own label. It is not a product, so product reports never count it.
const vertical = platformBusiness.vertical as unknown as TanyVertical;
/** A vendor may paste a sign-in code; it is never stored. */
const withoutCodes = (text: string) => text.replace(/(?<!\d)\d{6}(?!\d)/g, "[code]");

/**
 * Answers a message sent to Tany's own number. Tany's vendor desk says who the sender is: a vendor's own account
 * questions are answered from live data, everything else by the editable auto-reply. No customer record is created.
 */
export async function answerVendorMessage(business: { id: string; whatsappPhoneNumberId: string; settings?: Record<string, unknown> }, message: IncomingWhatsAppMessage, request?: Request, profileName?: unknown) {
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
    let replyType: string = "stored";
    // A retried webhook whose reply was already sent asks nothing again: no second lookup, no second payment link.
    if (!(await hasStoredReply(messageId, business.id, request))) {
      const config = vendorAutoReplyFrom(business.settings?.vendorAutoReply);
      // A shop customer sending the code from a Tany sign-in page ("Verify with WhatsApp"): Tany answers it, nothing else does.
      const verified = input.text && looksLikeSignInCode(input.text) ? await tanyPhoneVerify(from, input.text, typeof profileName === "string" ? profileName : "") : null;
      const account = verified?.matched ? null : await tanyAccount(from);
      const step = verified?.matched ? null : accountStep(input, account, config);
      const reply =
        verified?.matched ? { type: "text" as const, body: verified.reply }
        : step?.kind === "pay" ? payLinkReply(await tanyPayLink(from, step.dealerId, step.plan, step.cycle), step.shopName, config)
        : step?.kind === "reply" ? step.reply
        : vendorReply(input, config);
      const sent = await sendWhatsAppMessage({ phoneNumberId: business.whatsappPhoneNumberId, to: from, reply });
      await storeOutgoingMessage({
        request, incomingMessageId: messageId, businessId: business.id, vertical, customerPhone: from,
        messageId: sent?.messages?.[0]?.id ?? `reply:${messageId}`, type: reply.type === "text" ? "text" : "interactive",
        text: reply.body, body: reply.body, replyType: reply.type, whatsappTimestamp: null,
      });
      replyType = reply.type;
    }
    await markMessageProcessed(claim);
    return { success: true, businessId: business.id, replyType };
  } catch (error) {
    await markMessageFailed(claim, error);
    throw error;
  }
}
