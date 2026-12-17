"use server";
import { requireDashboardAccess } from "@/lib/admin/dashboard-session";
import { loadBusiness } from "@/app/business/_components/load-business";
import type { TanyVertical } from "@/lib/messaging/types";
import { findStarter } from "@/lib/templates/starters";
import { copyStarter, refresh, remove, save, submit, withScope, type TemplateActionResult, type TemplateScope } from "./manage-templates";

const scope = (businessId: string) => async (): Promise<TemplateScope & { product: TanyVertical }> => {
  await requireDashboardAccess(businessId);
  const { vertical } = await loadBusiness(businessId);
  return { ownerId: businessId, path: `/business/${encodeURIComponent(businessId)}/templates`, product: vertical };
};

export async function copyStarterTemplate(businessId: string, starterKey: string): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => copyStarter(owner, findStarter(owner.product as TanyVertical, starterKey)));
}
export async function saveTemplate(businessId: string, id: string | null, input: unknown): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => save(owner, id, input));
}
export async function submitTemplate(businessId: string, id: string): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => submit(owner, id));
}
export async function refreshTemplate(businessId: string, id: string): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => refresh(owner, id));
}
export async function deleteTemplate(businessId: string, id: string): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => remove(owner, id));
}
