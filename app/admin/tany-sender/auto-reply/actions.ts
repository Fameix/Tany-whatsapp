"use server";
import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/admin/super-admin-session";
import { AutoReplyError, changeVendorAutomation, saveVendorAutomation, type AutomationInput } from "@/lib/admin/vendor-auto-reply";

const path = "/admin/tany-sender/auto-reply";
const failure = (error: unknown) => ({ ok: false as const, message: error instanceof AutoReplyError ? error.message : error instanceof Error && /Super Admin/.test(error.message) ? error.message : "Could not save. Try again." });

export async function saveVendorAutomationAction(input: AutomationInput) {
  try {
    await requireSuperAdmin();
    if (!input || typeof input !== "object") return { ok: false as const, message: "Check the automation and try again." };
    const id = await saveVendorAutomation(input);
    revalidatePath(path, "layout");
    return { ok: true as const, id };
  } catch (error) {
    if (!(error instanceof AutoReplyError)) console.error("[VENDOR_AUTO_REPLY_SAVE_FAILED]", { code: error instanceof Error ? error.name : "UNKNOWN" });
    return failure(error);
  }
}

export async function changeVendorAutomationAction(id: string, operation: "on" | "off" | "delete") {
  try {
    await requireSuperAdmin();
    if (typeof id !== "string" || !["on", "off", "delete"].includes(operation)) return { ok: false as const, message: "Unsupported action." };
    await changeVendorAutomation(id, operation);
    revalidatePath(path, "layout");
    return { ok: true as const };
  } catch (error) {
    return failure(error);
  }
}
