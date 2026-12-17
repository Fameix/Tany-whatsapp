import "server-only";
import { sql } from "drizzle-orm";
import { postgresDb } from "@/lib/data/postgres-client";
import { PostgresMessagingRepository } from "@/lib/data/postgres-messaging-repository";
import { signInCodeStatus } from "@/lib/integration/sign-in-code";
import { isPlatformBusiness, platformBusiness } from "@/lib/messaging/platform-business";
import { linkAuthenticationTemplate } from "@/lib/templates/meta-templates";
import type { ProductTestProduct } from "@/lib/admin/product-test-tenants";
import { getBusinessTemplate, listBusinessTemplates } from "@/lib/templates/repository";
import { isVendorTemplateOf } from "@/lib/templates/vendor-templates";
import { getClientWhatsAppConnection, type ClientWhatsAppConnection } from "@/lib/whatsapp/client-connection";
import { SetupError } from "@/lib/whatsapp/setup-service";

/** The approved sign-in code template on Tany's own WhatsApp account. */
export const signInTemplate = { name: "tany_login_code", language: "en" } as const;

const notConnected: ClientWhatsAppConnection = { status: "not_connected", displayName: "", displayPhone: "", catalogConnected: false, health: "not_available", setupMessage: "" };

async function platformRecord() {
  try { return await new PostgresMessagingRepository().getBusiness(platformBusiness.id); }
  catch (error) {
    if (error instanceof Error && error.message.includes("POSTGRES_TENANT_UNMAPPED")) return null;
    throw error;
  }
}

/** Creates Tany's own sender the first time its number is connected. Never changes an existing record. */
export async function ensureTanySender() {
  await postgresDb().execute(sql`insert into messaging_businesses(legacy_business_id,name,vertical,status,products,settings)
    values(${platformBusiness.id},${platformBusiness.name},${platformBusiness.vertical},'active','[]'::jsonb,'{}'::jsonb) on conflict (legacy_business_id) do nothing`);
  const record = await platformRecord();
  if (!record || !isPlatformBusiness(record) || !record.active)
    throw new SetupError("BUSINESS_UNAVAILABLE", "The Tany sender record is inactive or belongs to something else.", 409);
}

/** Finds Tany's approved sign-in template on the connected WhatsApp account. False when Meta has none there. */
export async function linkSignInTemplate() {
  const existing = (await listBusinessTemplates(platformBusiness.id)).find(item => item.name === signInTemplate.name && item.language === signInTemplate.language);
  return !!(existing ?? await linkAuthenticationTemplate(platformBusiness.id, signInTemplate.name, signInTemplate.language));
}

export async function loadTanySender() {
  if (!await platformRecord()) return { connection: notConnected, codes: null };
  const connection = await getClientWhatsAppConnection(platformBusiness.id);
  return { connection, codes: connection.status === "connected" ? await signInCodeStatus(platformBusiness.id) : null };
}

export async function tanySenderConnected() {
  return !!await platformRecord() && (await getClientWhatsAppConnection(platformBusiness.id)).status === "connected";
}

/** One product's vendor templates. Empty until the Tany sender exists. */
export async function listVendorTemplates(product: ProductTestProduct) {
  if (!await platformRecord()) return [];
  return (await listBusinessTemplates(platformBusiness.id)).filter(template => isVendorTemplateOf(product, template.name));
}

export async function getVendorTemplate(product: ProductTestProduct, id: string) {
  const template = await platformRecord() ? await getBusinessTemplate(platformBusiness.id, id) : null;
  return template && isVendorTemplateOf(product, template.name) ? template : null;
}
