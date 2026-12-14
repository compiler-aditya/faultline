import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, githubApiHeaders, readSession } from "@/lib/githubAuth";

export const runtime = "nodejs";

export interface GithubRepoSummary {
  fullName: string;
  private: boolean;
  description: string | null;
  language: string | null;
  homepage: string | null;
  pushedAt: string | null;
}

/** The signed-in user's repositories, most recently pushed first. */
export async function GET(req: NextRequest) {
  const session = readSession(req.cookies);
  if (!session) {
    return Response.json({ error: "Sign in with GitHub first." }, { status: 401 });
  }

  try {
    const res = await fetch(
      "https://api.github.com/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member",
      { headers: githubApiHeaders(session.token), signal: AbortSignal.timeout(8000) }
    );
    if (res.status === 401) {
      // The token was cancelled on GitHub's side: drop the dead session.
      const out = NextResponse.json(
        { error: "Your GitHub sign-in expired. Sign in again." },
        { status: 401 }
      );
      out.cookies.delete(SESSION_COOKIE);
      return out;
    }
    if (!res.ok) {
      return Response.json({ error: "GitHub did not return your repositories." }, { status: 502 });
    }
    const data = (await res.json()) as Array<{
      full_name?: string;
      private?: boolean;
      description?: string | null;
      language?: string | null;
      homepage?: string | null;
      pushed_at?: string | null;
    }>;
    const repos: GithubRepoSummary[] = data
      .filter((r) => typeof r.full_name === "string")
      .map((r) => ({
        fullName: r.full_name!,
        private: Boolean(r.private),
        description: r.description ?? null,
        language: r.language ?? null,
        homepage: r.homepage?.trim() ? r.homepage.trim() : null,
        pushedAt: r.pushed_at ?? null,
      }));
    return Response.json({ repos }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not reach GitHub." }, { status: 502 });
  }
}
