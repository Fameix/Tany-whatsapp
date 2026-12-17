import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { LoadingPanel } from "@/app/admin/components/shared";
import { TemplateEditor } from "@/app/business/_components/templates/template-editor";
import { localStagingWorkspace } from "@/lib/admin/product-test-data";
import { getVendorTemplate, tanySenderConnected } from "@/lib/admin/tany-sender";
import { vendorTemplateProduct } from "@/lib/admin/vendor-template-access";
import { workspaceRoot } from "@/lib/admin/workspace-root";
import { newVendorTemplate } from "@/lib/templates/vendor-templates";

type Props = { params: Promise<{ businessId: string; templateId: string }> };

async function Editor({ params }: Props) {
  await connection();
  const { businessId, templateId } = await params;
  const product = await vendorTemplateProduct(businessId);
  const root = `${await workspaceRoot(businessId)}/vendor-templates`;
  const [stored, connected] = await Promise.all([templateId === "new" ? null : getVendorTemplate(product, templateId), tanySenderConnected()]);
  if (templateId !== "new" && !stored) notFound();
  const template = stored
    ? {
      id: stored.id, status: stored.status, metaTemplateId: stored.metaTemplateId, rejectionReason: stored.rejectionReason, storedCategory: stored.storedCategory,
      content: { name: stored.name, category: stored.category, language: stored.language, header: stored.header, headerImage: stored.headerImage, body: stored.body, footer: stored.footer, buttons: stored.buttons, examples: stored.examples },
    }
    : { id: null, status: "draft" as const, metaTemplateId: null, rejectionReason: null, storedCategory: "utility", content: newVendorTemplate(product) };
  return <TemplateEditor key={template.id ?? "new"} businessId={businessId} root={root} template={template} connected={connected} localStaging={await localStagingWorkspace()} vendorProduct={product} />;
}

export default function Page(props: Props) {
  return <Suspense fallback={<LoadingPanel />}><Editor {...props} /></Suspense>;
}
