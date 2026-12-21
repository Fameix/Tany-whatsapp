"use client";
// The automations builder's "WhatsApp Preview" (app/admin/components/automations/whatsapp-preview.tsx), answering with
// Tany's real vendor auto-reply as it stands on screen, unsaved changes included. It runs in the browser: nothing is sent.
import { useEffect, useRef, useState } from "react";
import { List, MessageCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MessagingReply } from "@/lib/messaging/types";
import { vendorReply, type VendorAutoReply } from "@/lib/messaging/vendor-assistant";

type Choice = { id: string; title: string };
type Entry = { from: "vendor"; text: string } | { from: "tany"; reply: MessagingReply };

function Formatted({ text }: { text: string }) {
  return <>{text.split(/(\*[^*\n]+\*)/g).map((part, i) => (/^\*[^*\n]+\*$/.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong> : <span key={i}>{part}</span>))}</>;
}

function choicesOf(reply: MessagingReply): Choice[] {
  if (reply.type === "buttons") return reply.buttons;
  if (reply.type === "list") return reply.sections.flatMap(section => section.rows);
  return [];
}

function Bubble({ entry, onChoose }: { entry: Entry; onChoose: (choice: Choice) => void }) {
  const vendor = entry.from === "vendor";
  const body = entry.from === "vendor" ? entry.text : "body" in entry.reply ? String(entry.reply.body ?? "") : "";
  return (
    <div className={`flex animate-in fade-in slide-in-from-bottom-1 duration-200 motion-reduce:animate-none ${vendor ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[88%] overflow-hidden rounded-2xl px-3 py-2 shadow-sm ${vendor ? "rounded-br-sm bg-emerald-200 text-emerald-950" : "rounded-bl-sm bg-white text-stone-900"}`}>
        <p className="whitespace-pre-line break-words text-sm leading-5">{vendor ? body : <Formatted text={body} />}</p>
        <p className="mt-1 text-right text-[10px] text-stone-500">10:24 AM</p>
        {entry.from === "tany" && entry.reply.type === "list" && (
          <p className="-mx-3 mt-2 flex items-center justify-center gap-1.5 border-t border-stone-200 px-3 py-2 text-sm font-medium text-sky-700"><List className="size-4" aria-hidden="true" />{entry.reply.buttonText}</p>
        )}
        {entry.from === "tany" && choicesOf(entry.reply).map(choice => (
          <button key={choice.id} type="button" onClick={() => onChoose(choice)}
            className="-mx-3 flex min-h-11 w-[calc(100%+1.5rem)] items-center justify-center border-t border-stone-200 px-3 text-sm font-medium text-sky-700 transition-colors hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-700">
            {choice.title}
          </button>
        ))}
      </div>
    </div>
  );
}

export function VendorChatPreview({ config, title, sample = "hi" }: { config: VendorAutoReply; title?: string; sample?: string }) {
  const answer = (text: string, selectionId?: string): Entry => ({ from: "tany", reply: vendorReply({ type: selectionId ? "list" : "text", text, selectionId }, config) });
  const seed = (): Entry[] => [{ from: "vendor", text: sample }, answer(sample)];
  const [entries, setEntries] = useState<Entry[]>(seed);
  const [text, setText] = useState("");
  const chat = useRef<HTMLDivElement>(null);
  useEffect(() => { chat.current?.scrollTo({ top: chat.current.scrollHeight, behavior: "smooth" }); }, [entries]);

  const say = (said: string, selectionId?: string) => setEntries(current => [...current, { from: "vendor", text: said }, answer(said, selectionId)]);

  return (
    <section aria-label="WhatsApp Preview" className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div><h3 className="font-semibold">WhatsApp Preview</h3><p className="mt-1 text-xs text-muted-foreground">Try it like a vendor would</p>{title && <p className="mt-2 text-sm font-medium">{title}</p>}</div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEntries(seed())} aria-label="Restart preview"><RotateCcw className="size-4" aria-hidden="true" />Restart</Button>
      </div>
      <div className="flex items-center gap-3 bg-emerald-950 px-4 py-3 text-white"><span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-800"><MessageCircle className="size-5" aria-hidden="true" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold">Tany</p><p className="text-xs text-emerald-100">Business account</p></div></div>
      <div ref={chat} className="max-h-[60vh] min-h-80 space-y-3 overflow-y-auto bg-[radial-gradient(circle_at_1px_1px,rgba(120,113,108,.12)_1px,transparent_0)] bg-[size:18px_18px] bg-stone-100 p-4 dark:bg-stone-900">
        <p className="text-center text-[11px] text-muted-foreground">Today</p>
        {entries.map((entry, index) => <Bubble key={index} entry={entry} onChoose={choice => say(choice.title, choice.id)} />)}
      </div>
      <form className="flex gap-2 border-t p-3" onSubmit={event => { event.preventDefault(); if (text.trim()) { say(text.trim()); setText(""); } }}>
        <Input aria-label="Message" placeholder="Type a vendor's question..." value={text} maxLength={500} onChange={event => setText(event.target.value)} />
        <Button type="submit" size="sm" disabled={!text.trim()}>Send</Button>
      </form>
      <p className="border-t px-4 py-3 text-xs text-muted-foreground">Preview only — nothing is sent</p>
    </section>
  );
}
