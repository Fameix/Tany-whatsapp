"use client";
// The Automations screen (app/admin/components/automations), for Tany's own number: the answers vendors get, and recipes.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DEFAULT_FALLBACK, DEFAULT_WELCOME, type VendorAutoReply } from "@/lib/messaging/vendor-assistant";
import { changeVendorAutomationAction } from "./actions";
import type { VendorRecipe } from "./recipes";
import { VendorChatPreview } from "./vendor-chat-preview";

export const autoReplyPath = "/admin/tany-sender/auto-reply";

type Row = { id: string; name: string; trigger: string; detail: string; status: "On" | "Off" | "Always on"; inMenu: boolean; custom: boolean; switchable: boolean };

export function AutoReplyList({ config, recipes }: { config: VendorAutoReply; recipes: VendorRecipe[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const rows: Row[] = [
    { id: "welcome", name: "Welcome menu", trigger: "Conversation started", detail: config.welcome === DEFAULT_WELCOME ? "hi, hello, menu, help…" : "Your own greeting", status: "Always on", inMenu: false, custom: false, switchable: false },
    ...config.automations.map(a => ({
      id: a.id, name: a.name, trigger: "Keyword matched",
      detail: a.keywords.length ? a.keywords.slice(0, 4).join(", ") + (a.keywords.length > 4 ? "…" : "") : "Built-in keywords",
      status: (a.enabled ? "On" : "Off") as Row["status"], inMenu: a.inMenu && a.enabled, custom: !a.builtIn, switchable: true,
    })),
    { id: "fallback", name: "When nothing matches", trigger: "Customer message received", detail: config.fallback === DEFAULT_FALLBACK ? "Sends the topic list" : "Your own wording", status: "Always on", inMenu: false, custom: false, switchable: false },
  ];
  const change = (row: Row, operation: "on" | "off" | "delete") => start(async () => {
    if (operation === "delete" && !window.confirm(`Delete ${row.name}? Vendors who send its keywords get the built-in answers instead.`)) return;
    const result = await changeVendorAutomationAction(row.id, operation);
    setMessage(result.ok ? (operation === "delete" ? `${row.name} deleted.` : `${row.name} is ${operation}.`) : result.message);
    router.refresh();
  });
  const used = new Set(config.automations.map(a => a.name.toLowerCase()));

  return (
    <div className="space-y-6">
      {message && <p role="status" className="rounded-md border p-3 text-sm">{message}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
        <div className="min-w-0 overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/40">
              <tr>{["Automation", "Trigger", "Status", "In menu", "Actions"].map(h => <th key={h} className="whitespace-nowrap p-3 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id} className="border-t">
                  <td className="p-3 font-medium"><Link href={`${autoReplyPath}/${row.id}`} className="hover:underline">{row.name}</Link></td>
                  <td className="p-3"><div>{row.trigger}</div><div className="text-xs text-muted-foreground">{row.detail}</div></td>
                  <td className="p-3"><Badge variant={row.status === "Off" ? "outline" : "secondary"}>{row.status}</Badge></td>
                  <td className="p-3">{row.inMenu ? "Yes" : "No"}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" asChild><Link href={`${autoReplyPath}/${row.id}`}>Edit</Link></Button>
                      {row.switchable && <Button size="sm" variant="ghost" disabled={pending} onClick={() => change(row, row.status === "On" ? "off" : "on")}>{row.status === "On" ? "Pause" : "Resume"}</Button>}
                      {row.custom && <Button size="sm" variant="ghost" disabled={pending} onClick={() => change(row, "delete")}>Delete</Button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <aside className="min-w-0 lg:sticky lg:top-6">
          <VendorChatPreview config={config} title="Tany's number as it answers now" />
        </aside>
      </div>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Automation recipes</h2>
          <p className="mt-1 text-sm text-muted-foreground">A recipe sets up the keywords for a question vendors ask. You write the answer, then publish.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {recipes.filter(recipe => !used.has(recipe.name.toLowerCase())).map(recipe => (
            <Card key={recipe.key}>
              <CardContent className="flex h-full flex-col gap-2 p-4">
                <h3 className="font-medium">{recipe.name}</h3>
                <p className="text-sm text-muted-foreground">{recipe.description}</p>
                <dl className="space-y-1 text-xs">
                  <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">When</dt><dd>Keyword matched · {recipe.keywords.join(", ")}</dd></div>
                  <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">Sends</dt><dd>Send text message · your answer</dd></div>
                </dl>
                <div className="mt-auto pt-2"><Button size="sm" variant="outline" asChild><Link href={`${autoReplyPath}/new?recipe=${recipe.key}`}>Use recipe</Link></Button></div>
              </CardContent>
            </Card>
          ))}
        </div>
        <Button variant="ghost" asChild><Link href={`${autoReplyPath}/new`}><Plus className="size-4" />Start from scratch instead</Link></Button>
      </section>
    </div>
  );
}
