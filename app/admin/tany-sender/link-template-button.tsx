"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LinkTemplateButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const link = async () => {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/tany-sender?action=link-template", { method: "POST" });
      const result = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Could not find the template. Please try again.");
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not find the template. Please try again."); }
    finally { setPending(false); }
  };
  return (
    <div className="space-y-2">
      <Button className="min-h-11" disabled={pending} onClick={() => void link()}>{pending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}Find template</Button>
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
    </div>
  );
}
