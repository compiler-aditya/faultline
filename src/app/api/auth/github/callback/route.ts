import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
  STATE_COOKIE,
  callbackUrl,
  githubApiHeaders,
  githubAuthConfig,
  sealSession,
} from "@/lib/githubAuth";

export const runtime = "nodejs";

function sameState(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** GitHub sends the user back here with a one-time code, which is swapped for a token. */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const fail = (reason: string) => {
    const res = NextResponse.redirect(`${origin}/?github=error&reason=${reason}`);
    res.cookies.delete(STATE_COOKIE);
    return res;
  };

  const config = githubAuthConfig();
  if (!config) return fail("config");

  const params = req.nextUrl.searchParams;
  if (params.get("error")) return fail("denied");

  const code = params.get("code") ?? "";
  const state = params.get("state") ?? "";
  const expected = req.cookies.get(STATE_COOKIE)?.value ?? "";
  // The state proves this browser started the sign-in; without it anyone could plant a session.
  if (!code || !state || !expected || !sameState(state, expected)) return fail("state");

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: callbackUrl(origin),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      scope?: string;
      error?: string;
    };
    if (!tokenRes.ok || !tokenData.access_token) return fail("exchange");

    const userRes = await fetch("https://api.github.com/user", {
      headers: githubApiHeaders(tokenData.access_token),
      signal: AbortSignal.timeout(8000),
    });
    if (!userRes.ok) return fail("exchange");
    const user = (await userRes.json()) as { login?: string; avatar_url?: string };
    if (!user.login) return fail("exchange");

    const res = NextResponse.redirect(`${origin}/?github=connected`);
    res.cookies.set(
      SESSION_COOKIE,
      sealSession(
        {
          token: tokenData.access_token,
          login: user.login,
          avatarUrl: user.avatar_url ?? "",
          scope: tokenData.scope ?? "",
        },
        config.sessionSecret
      ),
      {
        httpOnly: true,
        secure: origin.startsWith("https://"),
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_MAX_AGE_S,
      }
    );
    res.cookies.delete(STATE_COOKIE);
    return res;
  } catch {
    return fail("exchange");
  }
}
