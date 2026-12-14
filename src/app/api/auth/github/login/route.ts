import { NextRequest, NextResponse } from "next/server";
import {
  STATE_COOKIE,
  STATE_MAX_AGE_S,
  buildAuthorizeUrl,
  callbackUrl,
  githubAuthConfig,
  newState,
} from "@/lib/githubAuth";

export const runtime = "nodejs";

/** Starts GitHub sign-in. `?private=1` also asks for access to private repositories. */
export async function GET(req: NextRequest) {
  const config = githubAuthConfig();
  const origin = req.nextUrl.origin;
  if (!config) {
    return NextResponse.redirect(`${origin}/?github=error&reason=config`);
  }

  const state = newState();
  const res = NextResponse.redirect(
    buildAuthorizeUrl({
      clientId: config.clientId,
      redirectUri: callbackUrl(origin),
      state,
      includePrivate: req.nextUrl.searchParams.get("private") === "1",
    })
  );
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: STATE_MAX_AGE_S,
  });
  return res;
}
