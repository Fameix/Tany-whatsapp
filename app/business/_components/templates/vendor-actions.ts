"use server";
import { DashboardAuthorizationError } from "@/lib/admin/dashboard-session";
import { workspaceProductFor } from "@/lib/admin/product-workspace";
import { requireSuperAdmin } from "@/lib/admin/super-admin-session";
import { ensureTanySender } from "@/lib/admin/tany-sender";
import { platformBusiness } from "@/lib/messaging/platform-business";
import { isVendorTemplateOf, vendorStarters, vendorTemplateIssues } from "@/lib/templates/vendor-templates";
import { copyStarter, refresh, remove, save, submit, withScope, type TemplateActionResult, type TemplateScope } from "./manage-templates";

/** Super Admin only. `businessId` is the product workspace's business; it names the product, and the templates
 * themselves belong to the Tany sender. Other products' templates and the sign-in template are out of reach. */
const scope = (businessId: string) => async (): Promise<TemplateScope> => {
  await requireSuperAdmin();
  const product = workspaceProductFor(businessId);
  if (!product) throw new DashboardAuthorizationError("Unknown product.", 403);
  await ensureTanySender();
  return {
    ownerId: platformBusiness.id, path: `/business/${encodeURIComponent(businessId)}/vendor-templates`, product,
    includes: name => isVendorTemplateOf(product, name),
    pictures: true,
    check: content => vendorTemplateIssues(product, content)[0]?.message,
  };
};

export async function copyVendorStarter(businessId: string, starterKey: string, form?: FormData): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => copyStarter(owner, vendorStarters[workspaceProductFor(businessId)!].find(item => item.key === starterKey), form?.get("picture")));
}
export async function saveVendorTemplate(businessId: string, id: string | null, input: unknown, form?: FormData): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => save(owner, id, input, form?.get("picture")));
}
export async function submitVendorTemplate(businessId: string, id: string): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => submit(owner, id));
}
export async function refreshVendorTemplate(businessId: string, id: string): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => refresh(owner, id));
}
export async function deleteVendorTemplate(businessId: string, id: string): Promise<TemplateActionResult> {
  return withScope(scope(businessId), owner => remove(owner, id));
}
