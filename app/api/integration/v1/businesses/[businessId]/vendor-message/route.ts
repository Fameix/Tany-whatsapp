import { integrationResponse } from "@/lib/integration/http";
import { sendVendorMessage } from "@/lib/integration/vendor-message";

/** Tany's main app sends vendors one approved template through here, from Tany's own number. */
export async function POST(request: Request, context: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await context.params;
  return integrationResponse(request, { kind: "business", businessId }, async () => sendVendorMessage(businessId, await request.json(), new URL(request.url).origin));
}
