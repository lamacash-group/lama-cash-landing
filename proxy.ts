import createMiddleware from 'next-intl/middleware';
import { NextRequest } from 'next/server';
import { routing } from "@/app/i18n/routing";
import { REFERRAL_COOKIE_NAME, getReferralCookieMaxAgeSeconds, normalizeRefCode } from "@/lib/referral/referral";

const intlMiddleware = createMiddleware(routing);

export default function middleware(request: NextRequest) {
  const response = intlMiddleware(request);

  const ref = normalizeRefCode(request.nextUrl.searchParams.get("ref"));
  if (ref) {
    response.cookies.set(REFERRAL_COOKIE_NAME, ref, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: getReferralCookieMaxAgeSeconds(),
      secure: process.env.NODE_ENV === "production",
    });
  }

  return response;
}

export const config = {
  matcher: [
    '/',
    '/(uk|ru|en)/:path*',
    '/((?!api|_next|_vercel|studio|admin|partner|.*\\..*).*)'
  ]
};