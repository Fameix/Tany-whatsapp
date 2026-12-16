import { integrationResponse } from "@/lib/integration/http";
import { sendSignInCode, signInCodeStatus } from "@/lib/integration/sign-in-code";

/** Which number and template send this business's codes, and how the last 7 days' codes were delivered. Sends nothing. */
export async function GET(request: Request, context: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await context.params;
  return integrationResponse(request, { kind: "business", businessId }, () => signInCodeStatus(businessId));
}

/** Tany's main app sends vendors' one-time codes through here, so the WhatsApp token never leaves this service. */
export async function POST(request: Request, context: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await context.params;
  return integrationResponse(request, { kind: "business", businessId }, async () => sendSignInCode(businessId, await request.json()));
}
