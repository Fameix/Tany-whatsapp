import { NextRequest, NextResponse } from "next/server";
import { DashboardAuthorizationError } from "@/lib/admin/dashboard-session";
import { requireSuperAdmin } from "@/lib/admin/super-admin-session";
import { ensureTanySender, linkSignInTemplate } from "@/lib/admin/tany-sender";
import { databaseMode } from "@/lib/data/repository";
import { platformBusiness } from "@/lib/messaging/platform-business";
import { TemplateSubmissionError } from "@/lib/templates/meta-templates";
import { completeEmbeddedSignup } from "@/lib/whatsapp/embedded-signup-service";
import { disconnectWhatsAppSetup, SetupError } from "@/lib/whatsapp/setup-service";

const json = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });

/** Super Admin only: connects, disconnects and links the sign-in template of Tany's own number. */
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin || request.nextUrl.protocol !== "https:") return json({ message: "Invalid request origin." }, 403);
  try {
    await requireSuperAdmin();
    if (databaseMode() !== "postgres") return json({ message: "The Tany sender is unavailable in this environment." }, 503);
    const action = request.nextUrl.searchParams.get("action");
    if (action === "signup") {
      const input = await request.json();
      await ensureTanySender();
      await completeEmbeddedSignup(platformBusiness.id, input);
      // The number is connected either way; the page offers "Find template" when this did not work.
      await linkSignInTemplate().catch(error => console.error("[TANY_SENDER_TEMPLATE_LINK_FAILED]", { error: error instanceof Error ? error.name : "UNKNOWN" }));
      return json({ ok: true, dashboardUrl: "/admin/tany-sender" });
    }
    if (action === "disconnect") {
      await disconnectWhatsAppSetup(platformBusiness.id);
      return json({ ok: true });
    }
    if (action === "link-template")
      return await linkSignInTemplate() ? json({ ok: true }) : json({ message: "Meta has no sign-in template on this WhatsApp account. Check that the right account is connected." }, 404);
    return json({ message: "Choose a valid action." }, 400);
  } catch (error) {
    if (error instanceof DashboardAuthorizationError || error instanceof SetupError) return json({ message: error.message }, error.status);
    if (error instanceof TemplateSubmissionError) return json({ message: error.message }, error.code === "META_UNAVAILABLE" ? 503 : 400);
    console.error("[TANY_SENDER_FAILED]", { error: error instanceof Error ? error.name : "UNKNOWN" });
    return json({ message: "Could not update the Tany sender. Please try again." }, error instanceof SyntaxError ? 400 : 503);
  }
}
