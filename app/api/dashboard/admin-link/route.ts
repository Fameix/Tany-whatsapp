import { NextRequest, NextResponse } from "next/server";
import { dashboardSessionCookieName, dashboardSessionCookieOptions } from "@/lib/admin/dashboard-cookie";
import { signIntegrationAccess, verifyIntegrationAccess } from "@/lib/integration/access";

/**
 * Super Admin sign-in with a link made by `npm run admin:online-link`. The link is signed with the
 * service secret and expires within two minutes; it is the only thing that opens /admin online.
 * It is stateless (the Worker has no Firestore), so it can be reopened until it expires.
 */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" };
  const secret = process.env.MESSAGING_SERVICE_SECRET ?? "";
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!(await verifyIntegrationAccess(secret, token, { kind: "directory" }, Date.now(), "tany-admin-link-v1")))
    return NextResponse.json({ message: "This sign-in link is invalid or expired. Create a new one." }, { status: 401, headers });
  const session = await signIntegrationAccess(secret, { kind: "directory" }, Date.now(), "tany-dashboard-v1", 3600);
  const response = new NextResponse(null, { status: 303, headers: { ...headers, Location: "/admin" } });
  response.cookies.set(dashboardSessionCookieName, session, { ...dashboardSessionCookieOptions, maxAge: 3600 });
  return response;
}
