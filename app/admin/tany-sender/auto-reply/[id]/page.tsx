import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection as requestConnection } from "next/server";
import { PageHeader } from "@/app/admin/components/control-center/ui";
import { LoadingPanel } from "@/app/admin/components/shared";
import { SuperAdminSignInRequired } from "@/app/admin/components/super-admin-sign-in-required";
import { isSuperAdmin } from "@/lib/admin/super-admin-session";
import { tanySenderConnected } from "@/lib/admin/tany-sender";
import { loadVendorAutoReply } from "@/lib/admin/vendor-auto-reply";
import { DEFAULT_FALLBACK, DEFAULT_WELCOME } from "@/lib/messaging/vendor-assistant";
import { AutoReplyBuilder, type BuilderTarget } from "../auto-reply-builder";
import { autoReplyPath } from "../auto-reply-list";
import { vendorRecipes } from "../recipes";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ recipe?: string }> };

async function Builder({ params, searchParams }: Props) {
  await requestConnection();
  if (!(await isSuperAdmin())) return <SuperAdminSignInRequired />;
  const [{ id }, { recipe: recipeKey }] = await Promise.all([params, searchParams]);
  const [config, connected] = await Promise.all([loadVendorAutoReply(), tanySenderConnected()]);

  let target: BuilderTarget;
  if (id === "welcome") target = { kind: "wording", id, name: "Welcome menu", trigger: "Conversation started", text: config.welcome === DEFAULT_WELCOME ? "" : config.welcome, placeholder: DEFAULT_WELCOME };
  else if (id === "fallback") target = { kind: "wording", id, name: "When nothing matches", trigger: "Customer message received", text: config.fallback === DEFAULT_FALLBACK ? "" : config.fallback, placeholder: DEFAULT_FALLBACK };
  else if (id === "new") {
    const recipe = vendorRecipes.find(r => r.key === recipeKey);
    target = { kind: "automation", isNew: true, automation: { id: "", name: recipe?.name ?? "", hint: recipe?.hint ?? "", keywords: recipe?.keywords ?? [], answer: "", enabled: false, inMenu: false, builtIn: false } };
  } else {
    const automation = config.automations.find(a => a.id === id);
    if (!automation) notFound();
    target = { kind: "automation", isNew: false, automation };
  }
  const title = target.kind === "wording" ? target.name : target.automation.name || "New automation";
  const status = target.kind === "wording" ? "Always on" : target.isNew ? "New automation" : target.automation.enabled ? "Published" : target.automation.builtIn ? "Off" : "Draft";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link href={autoReplyPath} className="text-xs font-medium text-muted-foreground hover:text-foreground">← Back to automations</Link>
      <PageHeader title={title} description={status} />
      {/* New automations get an id when first saved; the key keeps the form fresh after that. */}
      <AutoReplyBuilder key={target.kind === "automation" ? target.automation.id || "new" : target.id} target={target} config={config} connected={connected} />
    </div>
  );
}

export default function Page(props: Props) {
  return <Suspense fallback={<LoadingPanel />}><Builder {...props} /></Suspense>;
}
