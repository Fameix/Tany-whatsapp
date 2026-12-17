import "server-only";
import { objectInput, stringInput, AdminValidationError } from "@/lib/admin/validation";
import { databaseMode, runtimeRepositoryFor } from "@/lib/data/repository";
import { PostgresMessagingRepository } from "@/lib/data/postgres-messaging-repository";
import { IntegrationError } from "@/lib/integration/http";
import { isPlatformBusiness } from "@/lib/messaging/platform-business";
import { headerImagePath, isSendableWithBodyParameters, metaComponents, templateVariables } from "@/lib/templates/model";
import { listBusinessTemplates, type BusinessTemplate } from "@/lib/templates/repository";
import { isAnyVendorTemplate } from "@/lib/templates/vendor-templates";
import { sendingAccessToken } from "@/lib/whatsapp/runtime-account";

export type VendorMessage = { phone: string; template: string; language: string; parameters: string[]; /** Public https link to the header picture. */ image?: string };

/** Meta refuses new lines, tabs and long runs of spaces inside a value. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

export function vendorMessagePayload({ phone, template, language, parameters, image }: VendorMessage) {
  const components = [
    ...(image ? [{ type: "header", parameters: [{ type: "image", image: { link: image } }] }] : []),
    ...(parameters.length ? [{ type: "body", parameters: parameters.map(text => ({ type: "text", text })) }] : []),
  ];
  return {
    messaging_product: "whatsapp", recipient_type: "individual", to: phone.replace(/^\+/, ""), type: "template",
    template: { name: template, language: { code: language }, ...(components.length ? { components } : {}) },
  };
}

/** Why this template can't be sent with these values, or null. Account messages only: offers need recorded consent and a working "Stop offers" first. */
export function vendorTemplateProblem(template: BusinessTemplate | undefined, parameters: string[]): string | null {
  if (!template || template.status !== "approved") return "TEMPLATE_NOT_APPROVED";
  // Meta can move an approved template to Marketing.
  if (template.storedCategory !== "utility") return "TEMPLATE_NOT_UTILITY";
  return templateVariables(template.body).length === parameters.length && isSendableWithBodyParameters(metaComponents({ ...template, headerImage: "" })) ? null : "TEMPLATE_CHANGED";
}

async function platformNumber(businessId: string) {
  const repository = await runtimeRepositoryFor();
  const business = await repository.getBusiness(businessId);
  if (!business || !isPlatformBusiness(business)) throw new IntegrationError(403, "NOT_PLATFORM_SENDER");
  const account = await repository.getWhatsAppAccount(businessId);
  if (!business.active || account?.status !== "connected" || !business.whatsappPhoneNumberId || account.phoneNumberId !== business.whatsappPhoneNumberId)
    throw new IntegrationError(409, "NOT_CONNECTED");
  return business.whatsappPhoneNumberId;
}

/** SEND_FAILED: Meta refused it. SEND_UNKNOWN: no clear answer, so it may have been delivered and must not be repeated. */
async function deliver(phoneNumberId: string, message: VendorMessage): Promise<string> {
  const token = await sendingAccessToken(phoneNumberId).catch(() => { throw new IntegrationError(409, "NOT_CONNECTED"); });
  let response: Response;
  try {
    response = await fetch(`https://graph.facebook.com/v26.0/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(vendorMessagePayload(message)),
    });
  } catch { throw new IntegrationError(502, "SEND_UNKNOWN"); }
  const result = await response.json().catch(() => null) as { messages?: { id?: string }[]; error?: { code?: unknown } } | null;
  const id = result?.messages?.[0]?.id;
  if (response.ok && id) return String(id);
  console.error("[VENDOR_MESSAGE_FAILED]", { template: message.template, status: response.status, metaError: typeof result?.error?.code === "number" ? result.error.code : null });
  throw new IntegrationError(502, response.status >= 400 && response.status < 500 ? "SEND_FAILED" : "SEND_UNKNOWN");
}

type Deps = { number?: typeof platformNumber; templates?: typeof listBusinessTemplates; deliver?: typeof deliver; store?: (businessId: string, message: VendorMessage, messageId: string) => Promise<void> };

async function store(businessId: string, message: VendorMessage, messageId: string) {
  if (["postgres", "dual-write"].includes(databaseMode()))
    await new PostgresMessagingRepository().storeVendorMessage(businessId, { messageId, phone: message.phone, template: message.template });
}

/** Sends a vendor one approved account message from Tany's own number. The caller decides who gets it and that they get it once.
 * The values are not stored or logged. `origin` is this service's own address, where WhatsApp downloads the header picture. */
export async function sendVendorMessage(businessId: string, input: unknown, origin: string, deps: Deps = {}) {
  const value = objectInput(input, ["phone", "template", "parameters"]);
  const phone = stringInput(value.phone, "phone", 16);
  const name = stringInput(value.template, "template", 120);
  if (!/^\+91[6-9]\d{9}$/.test(phone)) throw new AdminValidationError({ phone: "Use an Indian mobile number with +91." });
  // Never the sign-in template, or anything else this account holds.
  if (!isAnyVendorTemplate(name)) throw new AdminValidationError({ template: "Use a vendor template." });
  if (!Array.isArray(value.parameters) || value.parameters.length > 10) throw new AdminValidationError({ parameters: "Send up to 10 values." });
  const parameters = value.parameters.map(item => (typeof item === "string" ? oneLine(item) : ""));
  if (parameters.some(item => !item || item.length > 200)) throw new AdminValidationError({ parameters: "Each value needs 1 to 200 characters." });
  const phoneNumberId = await (deps.number ?? platformNumber)(businessId);
  const template = (await (deps.templates ?? listBusinessTemplates)(businessId)).find(item => item.name === name && item.language === "en");
  const problem = vendorTemplateProblem(template, parameters);
  if (problem) throw new IntegrationError(409, problem);
  const message = { phone, template: name, language: "en", parameters, ...(template!.headerImage ? { image: `${origin}${headerImagePath(template!.headerImage)}` } : {}) };
  const messageId = await (deps.deliver ?? deliver)(phoneNumberId, message);
  // It is already sent: a record that can't be saved must not make the caller think otherwise.
  await (deps.store ?? store)(businessId, message, messageId).catch(() => console.error("[VENDOR_MESSAGE_RECORD_FAILED]", { messageId }));
  return { sent: true };
}
