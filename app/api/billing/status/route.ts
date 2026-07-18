import { NextResponse } from "next/server";
import { getCurrentUser, hasActiveAccess } from "../../../lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ active: false, authenticated: false }, { status: 401 });
  return NextResponse.json({
    active: hasActiveAccess(user),
    authenticated: true,
    bypass: user.role === "superadmin",
    expiresAt: user.accessExpiresAt?.toISOString() || null,
  });
}
