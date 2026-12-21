import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { postgresDb } from "@/lib/data/postgres-client";
import { PostgresMessagingRepository } from "@/lib/data/postgres-messaging-repository";
import { platformBusiness } from "@/lib/messaging/platform-business";
import {
  automationIssues, LIMITS, normaliseKeyword, storedFrom, vendorAutoReplyFrom,
  type VendorAutoReply, type VendorAutomation,
} from "@/lib/messaging/vendor-assistant";

/** Super Admin's wording for the answers on Tany's number. Kept in the Tany sender's settings, under `vendorAutoReply`. */
export class AutoReplyError extends Error {}

export async function loadVendorAutoReply(): Promise<VendorAutoReply> {
  const record = await new PostgresMessagingRepository().getBusiness(platformBusiness.id).catch(() => null);
  return vendorAutoReplyFrom(record?.settings?.vendorAutoReply);
}

async function store(config: VendorAutoReply) {
  const value = JSON.stringify(storedFrom(config));
  // Only this one key changes: the sender's other settings stay as they are.
  const rows = await postgresDb().execute(sql`update messaging_businesses
    set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{vendorAutoReply}', ${value}::jsonb, true), updated_at = now()
    where legacy_business_id = ${platformBusiness.id} returning legacy_business_id`);
  if (!(rows as unknown as { rows?: unknown[] }).rows?.length)
    throw new AutoReplyError("Connect Tany's number first: the Tany sender doesn't exist yet.");
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max + 1) : "");

export type AutomationInput = { id?: string; name?: unknown; hint?: unknown; keywords?: unknown; answer?: unknown; enabled?: unknown; inMenu?: unknown };

/** Saves one automation, or the welcome (`id: "welcome"`) or fallback (`id: "fallback"`) wording. Returns its id. */
export async function saveVendorAutomation(input: AutomationInput): Promise<string> {
  const config = await loadVendorAutoReply();
  if (input.id === "welcome" || input.id === "fallback") {
    const wording = text(input.answer, LIMITS.answer).trim();
    if (wording.length > (input.id === "welcome" ? LIMITS.welcome : LIMITS.answer)) throw new AutoReplyError("That message is too long.");
    await store({ ...config, [input.id]: wording });
    return input.id;
  }
  const existing = input.id ? config.automations.find(a => a.id === input.id) : undefined;
  if (input.id && !existing) throw new AutoReplyError("This automation was deleted.");
  if (!existing && config.automations.filter(a => !a.builtIn).length >= LIMITS.automations)
    throw new AutoReplyError(`You can have up to ${LIMITS.automations} of your own automations. Delete one you no longer use.`);
  const keywords = Array.isArray(input.keywords) ? [...new Set(input.keywords.map(k => normaliseKeyword(String(k))).filter(Boolean))] : [];
  const automation: VendorAutomation = {
    id: existing?.id ?? `c_${randomBytes(6).toString("hex")}`,
    name: text(input.name, LIMITS.name).trim(),
    hint: text(input.hint, LIMITS.hint).trim().slice(0, LIMITS.hint),
    keywords,
    answer: text(input.answer, LIMITS.answer).trim(),
    enabled: input.enabled === true,
    inMenu: input.inMenu === true,
    builtIn: existing?.builtIn ?? false,
  };
  const others = config.automations.filter(a => a.id !== automation.id);
  const issues = automationIssues(automation, others);
  if (issues.length) throw new AutoReplyError(issues[0]);
  await store({ ...config, automations: existing ? config.automations.map(a => (a.id === automation.id ? automation : a)) : [automation, ...config.automations] });
  return automation.id;
}

export async function changeVendorAutomation(id: string, operation: "on" | "off" | "delete") {
  const config = await loadVendorAutoReply();
  const automation = config.automations.find(a => a.id === id);
  if (!automation) throw new AutoReplyError("This automation was deleted.");
  if (operation === "delete") {
    if (automation.builtIn) throw new AutoReplyError("Built-in answers can be switched off, not deleted.");
    await store({ ...config, automations: config.automations.filter(a => a.id !== id) });
    return;
  }
  const next = { ...automation, enabled: operation === "on" };
  if (next.enabled) {
    const issues = automationIssues(next, config.automations.filter(a => a.id !== id));
    if (issues.length) throw new AutoReplyError(issues[0]);
  }
  await store({ ...config, automations: config.automations.map(a => (a.id === id ? next : a)) });
}
