import Link from "next/link";
import { Suspense } from "react";
import { connection as requestConnection } from "next/server";
import { PageHeader } from "@/app/admin/components/control-center/ui";
import { LoadingPanel } from "@/app/admin/components/shared";
import { SuperAdminSignInRequired } from "@/app/admin/components/super-admin-sign-in-required";
import { WhatsAppAccountActions } from "@/app/dashboard/messaging/_components/whatsapp-account-actions";
import { WhatsAppConnection } from "@/app/dashboard/messaging/_components/whatsapp-connection";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isSuperAdmin } from "@/lib/admin/super-admin-session";
import { loadTanySender } from "@/lib/admin/tany-sender";
import { platformBusiness } from "@/lib/messaging/platform-business";
import { embeddedSignupClientConfiguration } from "@/lib/whatsapp/embedded-signup-service";
import { LinkTemplateButton } from "./link-template-button";

const path = "/admin/tany-sender";
const endpoint = "/api/admin/tany-sender";

async function TanySender() {
  await requestConnection();
  if (!(await isSuperAdmin())) return <SuperAdminSignInRequired />;
  const { connection, codes } = await loadTanySender();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Tany sender" description="Tany's own WhatsApp number. It sends vendors their sign-in codes and answers their questions about Tany." />
      {connection.status !== "connected"
        ? <div className="flex justify-center"><WhatsAppConnection businessId={platformBusiness.id} initialConnection={connection} embeddedSignup={embeddedSignupClientConfiguration()}
          description="Link Tany's own number to send vendors their sign-in codes and answer their questions." dashboardHref={path} signupEndpoint={`${endpoint}?action=signup`} connectLabel="Connect with Meta" /></div>
        : <>
          <Card><CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-medium">{connection.displayName || "Connected"}</h2>
              <p className="text-sm text-muted-foreground">{connection.displayPhone}</p>
            </div>
            <WhatsAppAccountActions status="Connected" hasConfiguredPhone businessId={platformBusiness.id} disconnectEndpoint={`${endpoint}?action=disconnect`} />
          </CardContent></Card>
          <Card><CardContent className="space-y-4 p-5">
            <h2 className="font-medium">Sign-in codes</h2>
            {codes?.ready
              ? <dl className="grid gap-4 text-sm sm:grid-cols-3">
                <div><dt className="text-muted-foreground">Template</dt><dd>{codes.template?.name}</dd></div>
                <div><dt className="text-muted-foreground">Quality</dt><dd className="capitalize">{codes.number?.quality ?? "Not available"}</dd></div>
                <div><dt className="text-muted-foreground">Last 7 days</dt><dd>{codes.last7Days ? `${codes.last7Days.sent + codes.last7Days.delivered + codes.last7Days.read} sent, ${codes.last7Days.failed} failed` : "Not available"}</dd></div>
              </dl>
              : <><p className="text-sm text-muted-foreground">Codes can&apos;t be sent yet: the approved sign-in template isn&apos;t linked to this number.</p><LinkTemplateButton /></>}
          </CardContent></Card>
          <Card><CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-medium">Auto-reply</h2>
              <p className="text-sm text-muted-foreground">The answers vendors get when they write to this number.</p>
            </div>
            <Button asChild variant="outline"><Link href="/admin/tany-sender/auto-reply">Manage automations</Link></Button>
          </CardContent></Card>
        </>}
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<LoadingPanel />}><TanySender /></Suspense>;
}
