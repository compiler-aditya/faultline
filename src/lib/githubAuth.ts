import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * GitHub sign-in (OAuth web flow), server side only.
 *
 * The access token never reaches the browser's JavaScript: it lives in an httpOnly cookie,
 * encrypted with a key derived from a server secret. Fault Line only ever READS repositories.
 */

export const SESSION_COOKIE = "fl_gh";
export const STATE_COOKIE = "fl_gh_state";
export const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30;
export const STATE_MAX_AGE_S = 60 * 10;

export interface GithubSession {
  token: string;
  login: string;
  avatarUrl: string;
  /** Space- or comma-separated scopes GitHub granted. */
  scope: string;
}

export interface GithubAuthConfig {
  clientId: string;
  clientSecret: string;
  /** Secret the session cookie is encrypted with. */
  sessionSecret: string;
}

/** Null when the server has no GitHub OAuth app configured: sign-in is then hidden. */
export function githubAuthConfig(
  env: Record<string, string | undefined> = process.env
): GithubAuthConfig | null {
  const clientId = env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = env.GITHUB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    sessionSecret: env.SESSION_SECRET?.trim() || clientSecret,
  };
}

const keyFrom = (secret: string) => createHash("sha256").update(secret).digest();

const toB64Url = (buf: Buffer) =>
  buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64Url = (text: string) =>
  Buffer.from(text.replace(/-/g, "+").replace(/_/g, "/"), "base64");

/** Encrypts a session for the cookie (AES-256-GCM: tampering makes it unreadable). */
export function sealSession(session: GithubSession, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(session), "utf8"), cipher.final()]);
  return toB64Url(Buffer.concat([iv, cipher.getAuthTag(), body]));
}

/** Returns the session, or null for a missing, forged, or wrongly keyed cookie. */
export function openSession(value: string | undefined, secret: string): GithubSession | null {
  if (!value) return null;
  try {
    const raw = fromB64Url(value);
    if (raw.length < 12 + 16 + 2) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(text) as Partial<GithubSession>;
    if (typeof parsed.token !== "string" || typeof parsed.login !== "string") return null;
    return {
      token: parsed.token,
      login: parsed.login,
      avatarUrl: typeof parsed.avatarUrl === "string" ? parsed.avatarUrl : "",
      scope: typeof parsed.scope === "string" ? parsed.scope : "",
    };
  } catch {
    return null;
  }
}

export function newState(): string {
  return toB64Url(randomBytes(24));
}

/**
 * GitHub has no read-only permission for private repositories in an OAuth app: reading
 * them needs the "repo" scope, which also allows writing. So private access is opt-in,
 * and the default sign-in asks for nothing beyond the public profile.
 */
export function scopeFor(includePrivate: boolean): string {
  return includePrivate ? "read:user repo" : "read:user";
}

export function hasPrivateAccess(scope: string): boolean {
  return scope
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .includes("repo");
}

export function buildAuthorizeUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
  includePrivate: boolean;
}): string {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", opts.clientId);
  url.searchParams.set("redirect_uri", opts.redirectUri);
  url.searchParams.set("scope", scopeFor(opts.includePrivate));
  url.searchParams.set("state", opts.state);
  url.searchParams.set("allow_signup", "false");
  return url.toString();
}

/** Where GitHub sends the user back to. APP_URL overrides the request's own origin. */
export function callbackUrl(requestOrigin: string, env: Record<string, string | undefined> = process.env): string {
  const base = (env.APP_URL?.trim() || requestOrigin).replace(/\/+$/, "");
  return `${base}/api/auth/github/callback`;
}

/** Reads the signed-in session from a request's cookies. */
export function readSession(
  cookies: { get(name: string): { value: string } | undefined },
  config: GithubAuthConfig | null = githubAuthConfig()
): GithubSession | null {
  if (!config) return null;
  return openSession(cookies.get(SESSION_COOKIE)?.value, config.sessionSecret);
}

export function githubApiHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": "faultline-openui",
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}
