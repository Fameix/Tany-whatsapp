"use client";
// The automation builder (app/admin/components/automations/automation-builder.tsx) for one answer on Tany's number:
// numbered steps on the left, the WhatsApp Preview on the right.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { automationIssues, LIMITS, normaliseKeyword, type VendorAutoReply, type VendorAutomation } from "@/lib/messaging/vendor-assistant";
import { saveVendorAutomationAction } from "./actions";
import { autoReplyPath } from "./auto-reply-list";
import { VendorChatPreview } from "./vendor-chat-preview";

const steps = ["Name", "Trigger", "Reply", "Review", "Publish"];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1.5 text-sm font-medium">{label}{children}{hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}</label>;
}

/** `wording` edits the welcome or the fallback message; `automation` edits one keyword answer. */
export type BuilderTarget =
  | { kind: "wording"; id: "welcome" | "fallback"; name: string; trigger: string; text: string; placeholder: string }
  | { kind: "automation"; automation: VendorAutomation; isNew: boolean };

export function AutoReplyBuilder({ target, config, connected }: { target: BuilderTarget; config: VendorAutoReply; connected: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [text, setText] = useState(target.kind === "wording" ? target.text : "");
  const [draft, setDraft] = useState<VendorAutomation | null>(target.kind === "automation" ? target.automation : null);
  const [keywords, setKeywords] = useState(target.kind === "automation" ? target.automation.keywords.join(", ") : "");

  const automation = draft ? { ...draft, keywords: [...new Set(keywords.split(",").map(normaliseKeyword).filter(Boolean))] } : null;
  const others = automation ? config.automations.filter(a => a.id !== automation.id) : [];
  const issues = automation ? automationIssues({ ...automation, enabled: true }, others) : text.length > LIMITS.answer ? ["That message is too long."] : [];
  // The preview answers with the draft in place, switched on, so it can be tried before publishing.
  const preview: VendorAutoReply = automation
    ? { ...config, automations: [{ ...automation, enabled: true }, ...others] }
    : { ...config, [target.kind === "wording" ? target.id : "welcome"]: text.trim() || (target.kind === "wording" ? target.placeholder : "") };
  const name = automation ? automation.name : target.kind === "wording" ? target.name : "";
  const trigger = automation ? "Keyword matched" : target.kind === "wording" ? target.trigger : "";
  const sample = automation ? (automation.keywords[0] ?? (automation.builtIn ? automation.name : "hi")) : target.kind === "wording" && target.id === "fallback" ? "can you fix my printer" : "hi";

  const save = (publish: boolean) => start(async () => {
    if (publish && issues.length) { setMessage(issues[0]); return; }
    const result = await saveVendorAutomationAction(automation
      ? { ...automation, enabled: publish ? true : automation.builtIn ? automation.enabled : false }
      : { id: target.kind === "wording" ? target.id : undefined, answer: text });
    if (!result.ok) { setMessage(result.message); return; }
    if (publish) { router.push(autoReplyPath); router.refresh(); return; }
    setMessage(automation && !automation.builtIn ? "Saved as a draft. Publish it when ready." : "Saved.");
    if (target.kind === "automation" && target.isNew) router.replace(`${autoReplyPath}/${result.id}`);
    else router.refresh();
  });

  return (
    <div className="space-y-6">
      <nav aria-label="Builder progress">
        <ol className="flex flex-wrap gap-2">
          {steps.map((label, i) => (
            <li key={label}>
              <button type="button" onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined}
                className={`rounded-full border px-3 py-2 text-sm ${i === step ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                {i < step ? "✓" : i + 1} {label}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      {message && <p role="status" className="rounded-md border p-3 text-sm">{message}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
        <Card>
          <CardContent className="space-y-5 p-6">
            <h2 className="text-lg font-semibold">{steps[step]}</h2>

            {step === 0 && (automation ? (
              <>
                <Field label="Automation name" hint={`Also its title in WhatsApp's topic list, so ${LIMITS.name} characters at most.`}>
                  <Input maxLength={LIMITS.name} placeholder="Payments and payouts" value={automation.name} onChange={e => setDraft(d => d && { ...d, name: e.target.value })} />
                </Field>
                <Field label="Short description (optional)" hint="Shown under the title in the topic list.">
                  <Input maxLength={LIMITS.hint} value={automation.hint} onChange={e => setDraft(d => d && { ...d, hint: e.target.value })} />
                </Field>
                {automation.builtIn && <p className="text-sm text-muted-foreground">One of Tany&apos;s built-in answers. You can change its words and add keywords; switching it off sends vendors the other answers instead.</p>}
                {!automation.builtIn && <p className="text-sm text-muted-foreground">Editing a published automation saves it as a draft. Publish again when ready.</p>}
              </>
            ) : (
              <Field label="Automation name"><Input value={name} disabled /></Field>
            ))}

            {step === 1 && (
              <>
                <Field label="When should this run?"><p className="text-sm font-normal">{trigger}</p></Field>
                {automation && (
                  <>
                    <Field label={automation.builtIn ? "Extra keywords (optional)" : "Keywords"} hint="Separate keywords with commas. Matching ignores letter case.">
                      <Input value={keywords} placeholder="razorpay, upi, payout" onChange={e => setKeywords(e.target.value)} />
                    </Field>
                    {automation.builtIn && <p className="text-xs text-muted-foreground">It already answers the questions it was built for; these words add to them.</p>}
                    <label className="flex items-center justify-between gap-4 rounded-lg border p-3 text-sm">
                      <span><span className="font-medium">Also a topic in the menu</span><span className="block text-xs text-muted-foreground">WhatsApp&apos;s list holds {LIMITS.menu} topics.</span></span>
                      <Switch checked={automation.inMenu} onCheckedChange={on => setDraft(d => d && { ...d, inMenu: on })} />
                    </label>
                  </>
                )}
                {!automation && <p className="text-sm text-muted-foreground">{target.kind === "wording" && target.id === "welcome" ? "When a vendor says hi, hello or menu, or opens the chat. The topic list is added under it." : "When no automation matches the vendor's message. The topic list is added under it."}</p>}
              </>
            )}

            {step === 2 && (
              <Field label="Send text message" hint="Put a word between *stars* to make it bold. Every answer ends with More topics and Talk to our team buttons.">
                {automation
                  ? <Textarea rows={8} maxLength={LIMITS.answer} value={automation.answer} placeholder="Write the answer. Only say what is true on tany.in today." onChange={e => setDraft(d => d && { ...d, answer: e.target.value })} />
                  : <Textarea rows={5} maxLength={LIMITS.answer} value={text} placeholder={target.kind === "wording" ? target.placeholder : ""} onChange={e => setText(e.target.value)} />}
              </Field>
            )}

            {step === 3 && (
              <div className="space-y-4 text-sm">
                <h3 className="font-semibold">{name || "Untitled automation"}</h3>
                <p><strong>WHEN</strong> {trigger}{automation?.keywords.length ? `: ${automation.keywords.join(", ")}` : ""}</p>
                <p><strong>IF</strong> No additional conditions</p>
                <p className="whitespace-pre-line"><strong>THEN</strong> Send text message: {automation ? automation.answer || "Nothing written yet" : text || (target.kind === "wording" ? target.placeholder : "")}</p>
                {automation?.inMenu && <p className="text-muted-foreground">Also a topic in the menu.</p>}
                {issues.length > 0 && <ul className="list-disc space-y-1 pl-4 text-destructive">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
                <p className="text-muted-foreground">Only new messages are answered. Codes vendors paste are never stored.</p>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <Check className="size-8 text-primary" />
                <h3 className="font-semibold">Ready to publish?</h3>
                <p className="text-sm text-muted-foreground">Publishing changes what vendors get from Tany&apos;s number straight away{connected ? "." : ", once the number is connected."}</p>
                <Button disabled={pending} onClick={() => save(true)}>Publish Automation</Button>
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-3 border-t pt-5">
              <Button variant="ghost" asChild><Link href={autoReplyPath}>Cancel editing</Link></Button>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={pending} onClick={() => save(false)}>{automation && !automation.builtIn ? "Save draft" : "Save"}</Button>
                {step > 0 && <Button variant="outline" onClick={() => setStep(s => s - 1)}>Back</Button>}
                {step < steps.length - 1 && <Button onClick={() => { setMessage(""); setStep(s => s + 1); }}>Continue</Button>}
              </div>
            </div>
          </CardContent>
        </Card>
        <aside className="min-w-0 space-y-3 lg:sticky lg:top-6">
          {/* Starts again when the answer is first written, so the opening reply is never an empty bubble. */}
          <VendorChatPreview key={`${sample}|${automation?.answer.trim() ? "answer" : ""}`} config={preview} title={name || "Your automation"} sample={sample} />
          {automation && <div className="flex flex-wrap gap-1.5">{automation.keywords.map(k => <Badge key={k} variant="secondary">{k}</Badge>)}</div>}
        </aside>
      </div>
    </div>
  );
}
