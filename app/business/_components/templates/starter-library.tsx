"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { templateVariables } from "@/lib/templates/model";
import type { StarterTemplate } from "@/lib/templates/starters";
import { copyStarterTemplate } from "./actions";
import { copyVendorStarter } from "./vendor-actions";
import { CategoryBadge, TemplatePreview } from "./template-preview";

function StarterCard({ starter, businessId, root, vendor }: { starter: StarterTemplate; businessId: string; root: string; vendor: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const variables = templateVariables(starter.body);
  const use = () => startTransition(async () => {
    setError("");
    const form = new FormData();
    if (starter.picture) {
      const picture = await fetch(starter.picture).then(response => (response.ok ? response.blob() : null)).catch(() => null);
      if (!picture) { setError("The template's picture couldn't be loaded. Try again."); return; }
      form.set("picture", picture);
    }
    const result = await (vendor ? copyVendorStarter(businessId, starter.key, form) : copyStarterTemplate(businessId, starter.key));
    if (result.ok) router.push(`${root}/${encodeURIComponent(result.id)}`);
    else setError(result.message);
  });
  return (
    <article className="flex min-w-0 flex-col rounded-xl bg-card shadow-[0_1px_2px_rgb(9_9_11/0.05),0_0_0_1px_rgb(9_9_11/0.06)]">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold tracking-tight">{starter.title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{starter.purpose}</p>
        </div>
        <CategoryBadge category={starter.category} />
      </div>
      <TemplatePreview image={starter.picture} body={starter.body} buttons={starter.buttons} examples={starter.examples} compact className="mx-4 mt-4" />
      <dl className="mx-4 mt-4 flex flex-col gap-1 text-xs">
        <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">Variables</dt><dd className="min-w-0 text-foreground/80">{variables.length ? variables.map(n => `{{${n}}} ${starter.examples[n - 1]}`).join(" · ") : "None"}</dd></div>
        <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">Buttons</dt><dd className="min-w-0 text-foreground/80">{starter.buttons.length ? starter.buttons.map(button => button.text).join(" · ") : "None"}</dd></div>
      </dl>
      <div className="mt-auto flex items-center justify-between gap-2 px-4 pt-4 pb-4">
        <code className="truncate text-[11px] text-muted-foreground">{starter.key}</code>
        <Button size="sm" onClick={use} disabled={pending} aria-label={`Use the ${starter.title} template`}>
          {pending && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
          Use template
        </Button>
      </div>
      {error && <p role="alert" className="px-4 pb-4 text-xs text-primary">{error}</p>}
    </article>
  );
}

export function StarterLibrary({ starters, businessId, root, productLabel, vendor = false }: { starters: StarterTemplate[]; businessId: string; root: string; productLabel: string; vendor?: boolean }) {
  if (!starters.length)
    return <p className="rounded-xl bg-card px-6 py-10 text-center text-sm text-muted-foreground shadow-[0_0_0_1px_rgb(9_9_11/0.06)]">Starter templates for {productLabel} are coming soon. You can still create a template from scratch.</p>;
  const featured = starters.filter(starter => starter.featured);
  const groups = [
    { id: "featured", title: "Start here", description: "Welcome a customer and offer what they can do", items: featured },
    ...(["utility", "marketing"] as const).map(category => ({
      id: category,
      title: category === "utility" ? "Utility" : "Marketing",
      description: category === "utility" ? vendor ? "Facts about a vendor's account and orders" : "Order, payment and appointment updates" : vendor ? "Offers and news, only for vendors who agreed to them" : "Offers, follow-ups and feedback",
      items: starters.filter(starter => starter.category === category && !starter.featured),
    })),
  ].filter(group => group.items.length);
  return (
    <div className="flex flex-col gap-8">
      <p className="rounded-lg bg-muted/60 px-4 py-3 text-xs leading-5 text-muted-foreground">
        Starter templates are ready-made drafts for {productLabel}{vendor && " vendors"}. Using one creates a draft{!vendor && " for your business"} that you can edit and then submit to Meta. Templates can only be sent after Meta approves them.
      </p>
      {groups.map(group => (
        <section key={group.id} aria-labelledby={`starters-${group.id}`} className="flex flex-col gap-4">
          <div className="flex items-baseline gap-2">
            <h2 id={`starters-${group.id}`} className="text-sm font-semibold tracking-tight">{group.title}</h2>
            <span className="text-xs text-muted-foreground">{group.description} · {group.items.length}</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {group.items.map(starter => <StarterCard key={starter.key} starter={starter} businessId={businessId} root={root} vendor={vendor} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
