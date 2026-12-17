import "server-only";
import { notFound } from "next/navigation";
import { workspaceProductFor } from "./product-workspace";
import { isSuperAdmin } from "./super-admin-session";
import { isWorkspaceAlias } from "./workspace-root";

/** The product whose vendor templates this request manages. Exists only in Super Admin's product workspace. */
export async function vendorTemplateProduct(businessId: string) {
  const product = workspaceProductFor(businessId);
  if (!product || !(await isWorkspaceAlias()) || !(await isSuperAdmin())) notFound();
  return product;
}
