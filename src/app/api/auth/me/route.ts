import { NextRequest } from "next/server";
import { githubAuthConfig, hasPrivateAccess, readSession } from "@/lib/githubAuth";

export const runtime = "nodejs";

/** Who is signed in. Never returns the token. */
export async function GET(req: NextRequest) {
  const config = githubAuthConfig();
  const session = readSession(req.cookies, config);
  return Response.json(
    {
      configured: Boolean(config),
      signedIn: Boolean(session),
      login: session?.login ?? null,
      avatarUrl: session?.avatarUrl ?? null,
      privateAccess: session ? hasPrivateAccess(session.scope) : false,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
