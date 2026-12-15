import { integrationResponse } from "@/lib/integration/http";
import { sendSignInCode } from "@/lib/integration/sign-in-code";

/** Tany's main app sends vendors' one-time codes through here, so the WhatsApp token never leaves this service. */
export async function POST(request: Request, context: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await context.params;
  return integrationResponse(request, { kind: "business", businessId }, async () => sendSignInCode(businessId, await request.json()));
}
