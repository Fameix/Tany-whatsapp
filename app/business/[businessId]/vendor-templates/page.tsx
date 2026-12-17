import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Plus } from "lucide-react";
import { LoadingPanel } from "@/app/admin/components/shared";
import { StarterLibrary } from "@/app/business/_components/templates/starter-library";
import { TemplateList } from "@/app/business/_components/templates/template-list";
import { Button } from "@/components/ui/button";
import { localStagingWorkspace } from "@/lib/admin/product-test-data";
import { listVendorTemplates } from "@/lib/admin/tany-sender";
import { vendorTemplateProduct } from "@/lib/admin/vendor-template-access";
import { workspaceRoot } from "@/lib/admin/workspace-root";
import { platformBusiness } from "@/lib/messaging/platform-business";
import { verticalConfig } from "@/lib/messaging/vertical-config";
import { refreshPendingTemplates } from "@/lib/templates/meta-templates";
import { renderTemplateBody } from "@/lib/templates/model";
import { vendorStarters } from "@/lib/templates/vendor-templates";

type Props = { params: Promise<{ businessId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function VendorTemplates({ params, searchParams }: Props) {
  await connection();
  const { businessId } = await params;
  const product = await vendorTemplateProduct(businessId);
  const starters = (await searchParams).view === "starters";
  const root = `${await workspaceRoot(businessId)}/vendor-templates`;
  const productLabel = verticalConfig[product].label;
  let templates = starters ? [] : await listVendorTemplates(product);
  if (templates.length && !(await localStagingWorkspace()) && (await refreshPendingTemplates(platformBusiness.id, templates).catch(() => false)))
    templates = await listVendorTemplates(product);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 pb-8">
      <header className="flex flex-col gap-4 pt-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Vendor templates</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">Messages Tany sends to {productLabel} vendors from its own number.</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button asChild variant="ghost"><Link href={starters ? root : `${root}?view=starters`}>{starters ? "Back to templates" : "Browse starter templates"}</Link></Button>
          <Button asChild><Link href={`${root}/new`}><Plus aria-hidden="true" />Create template</Link></Button>
        </div>
      </header>
      {starters
        ? <StarterLibrary vendor starters={vendorStarters[product]} businessId={businessId} root={root} productLabel={productLabel} />
        : <TemplateList root={root} templates={templates.map(template => ({
          id: template.id, name: template.name, category: template.storedCategory, status: template.status, language: template.language,
          preview: renderTemplateBody(template.body, template.examples).replace(/\s+/g, " ").trim(), rejectionReason: template.rejectionReason, updatedAt: template.updatedAt,
        }))} />}
    </div>
  );
}

export default function Page(props: Props) {
  return <Suspense fallback={<LoadingPanel />}><VendorTemplates {...props} /></Suspense>;
}
