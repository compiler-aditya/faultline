import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, githubAuthConfig, readSession } from "@/lib/githubAuth";

export const runtime = "nodejs";

/** Signs out: forgets the session and asks GitHub to cancel the token. */
export async function POST(req: NextRequest) {
  const config = githubAuthConfig();
  const session = readSession(req.cookies, config);

  if (config && session) {
    // Best effort: if GitHub cannot be reached, the cookie is still removed.
    try {
      await fetch(`https://api.github.com/applications/${config.clientId}/token`, {
        method: "DELETE",
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "faultline-openui",
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`,
        },
        body: JSON.stringify({ access_token: session.token }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Ignore: signing out locally still works.
    }
  }

  const res = NextResponse.json({ signedIn: false });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
