import { NextRequest, NextResponse } from "next/server";
import { businessWorkspacePath } from "@/lib/admin/workspace-path";
import { PhoneLoginError, verifyBusinessLoginOtp, verifyPhoneLoginOtp } from "@/lib/admin/phone-login-service";
import { dashboardSessionCookieName, dashboardSessionCookieOptions } from "@/lib/admin/dashboard-cookie";

export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  try {
    const body = await request.json().catch(() => null) as { phone?: unknown; code?: unknown; businessId?: unknown } | null;
    if (!body || typeof body !== "object") return NextResponse.json({ message: "Invalid request." }, { status: 400, headers });
    if (typeof body.phone !== "string" || typeof body.code !== "string" || (body.businessId !== undefined && typeof body.businessId !== "string")) throw new PhoneLoginError("INVALID_OTP", 401);
    // WhatsApp OTP: a session for this one business (tenant-locked). SMS: the existing membership flow.
    const result = body.businessId
      ? await verifyBusinessLoginOtp(body.businessId, body.phone, body.code).then(({ token, businessId }) => ({ token, businesses: [], location: businessWorkspacePath(businessId) }))
      : await verifyPhoneLoginOtp(body.phone, body.code).then(({ token, businesses, selectedBusinessId }) =>
        ({ token, businesses, location: businesses.length === 1 ? businessWorkspacePath(selectedBusinessId!) : "/dashboard/select-business" }));
    const response = NextResponse.json({ businesses: result.businesses, location: result.location }, { headers });
    response.cookies.set(dashboardSessionCookieName, result.token, { ...dashboardSessionCookieOptions, maxAge: 8 * 60 * 60 });
    return response;
  } catch (error) {
    const failure = error instanceof PhoneLoginError ? error : null;
    if (!failure) console.error("[PHONE_LOGIN_VERIFY_FAILED]", { error: error instanceof Error ? `${error.name}: ${error.message.slice(0, 200)}` : "unknown" });
    const status = failure?.status ?? 503;
    const message = failure?.code === "RATE_LIMITED" ? "Too many attempts. Try again later." : failure?.code === "ACCOUNT_UNAVAILABLE" ? "This phone number does not have dashboard access." : failure?.code === "OTP_EXPIRED" ? "That code expired. Request a new one." : "The code is incorrect or could not be verified.";
    return NextResponse.json({ message }, { status, headers });
  }
}
