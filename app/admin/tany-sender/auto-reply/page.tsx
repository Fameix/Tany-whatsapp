import Link from "next/link";
import { Suspense } from "react";
import { connection as requestConnection } from "next/server";
import { Plus } from "lucide-react";
import { PageHeader } from "@/app/admin/components/control-center/ui";
import { LoadingPanel } from "@/app/admin/components/shared";
import { SuperAdminSignInRequired } from "@/app/admin/components/super-admin-sign-in-required";
import { Button } from "@/components/ui/button";
import { isSuperAdmin } from "@/lib/admin/super-admin-session";
import { tanySenderConnected } from "@/lib/admin/tany-sender";
import { loadVendorAutoReply } from "@/lib/admin/vendor-auto-reply";
import { AutoReplyList, autoReplyPath } from "./auto-reply-list";
import { vendorRecipes } from "./recipes";

async function AutoReply() {
  await requestConnection();
  if (!(await isSuperAdmin())) return <SuperAdminSignInRequired />;
  const [config, connected] = await Promise.all([loadVendorAutoReply(), tanySenderConnected()]);
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link href="/admin/tany-sender" className="text-xs font-medium text-muted-foreground hover:text-foreground">← Tany sender</Link>
      <PageHeader title="Auto-reply" description="Answers vendors get when they write to Tany's number. Your own automations are checked first, then the built-in answers."
        action={<Button asChild><Link href={`${autoReplyPath}/new`}><Plus className="size-4" />Create automation</Link></Button>} />
      {!connected && <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">Tany&apos;s number isn&apos;t connected, so vendors get no answers yet. You can set them up now.</p>}
      <AutoReplyList config={config} recipes={vendorRecipes} />
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<LoadingPanel />}><AutoReply /></Suspense>;
}
