import { NextResponse, type NextRequest } from "next/server";
import { safeInternalPath } from "./lib/redirects";

// Optimistic check (cookie presence only). The token is actually validated
// by Rails on every call made through src/lib/api.ts.
const TOKEN_COOKIE = "kinko_token";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = request.cookies.has(TOKEN_COOKIE);

  if (pathname.startsWith("/dashboard") && !hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if ((pathname === "/login" || pathname === "/register" || pathname === "/") && hasSession) {
    // Already logged in on the way back to the hosted checkout: go straight there.
    const next = safeInternalPath(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(next ?? "/dashboard", request.url));
  }

  if (pathname === "/" && !hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/register", "/dashboard/:path*"],
};
