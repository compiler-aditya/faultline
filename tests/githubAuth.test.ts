import { describe, expect, it } from "vitest";
import {
  buildAuthorizeUrl,
  callbackUrl,
  githubAuthConfig,
  hasPrivateAccess,
  newState,
  openSession,
  scopeFor,
  sealSession,
} from "../src/lib/githubAuth";

const session = {
  token: "gho_exampleTokenValue123",
  login: "octocat",
  avatarUrl: "https://avatars.githubusercontent.com/u/1",
  scope: "read:user",
};

describe("GitHub sign-in session", () => {
  it("round-trips a session through the encrypted cookie", () => {
    const sealed = sealSession(session, "server-secret");
    expect(sealed).not.toContain(session.token);
    expect(sealed).not.toContain("octocat");
    expect(openSession(sealed, "server-secret")).toEqual(session);
  });

  it("rejects a forged, tampered or wrongly keyed cookie", () => {
    const sealed = sealSession(session, "server-secret");
    expect(openSession(sealed, "another-secret")).toBeNull();
    const flipped = sealed.slice(0, -2) + (sealed.endsWith("A") ? "B" : "A") + sealed.slice(-1);
    expect(openSession(flipped, "server-secret")).toBeNull();
    expect(openSession("not-a-cookie", "server-secret")).toBeNull();
    expect(openSession(undefined, "server-secret")).toBeNull();
    expect(openSession("", "server-secret")).toBeNull();
  });

  it("uses a fresh random value for every seal and every state", () => {
    expect(sealSession(session, "s")).not.toBe(sealSession(session, "s"));
    expect(newState()).not.toBe(newState());
    expect(newState().length).toBeGreaterThanOrEqual(30);
  });
});

describe("GitHub sign-in configuration", () => {
  it("is off unless both the client id and secret are set", () => {
    expect(githubAuthConfig({})).toBeNull();
    expect(githubAuthConfig({ GITHUB_CLIENT_ID: "id" })).toBeNull();
    expect(githubAuthConfig({ GITHUB_CLIENT_ID: " ", GITHUB_CLIENT_SECRET: "x" })).toBeNull();
    expect(githubAuthConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "sec" })).toEqual({
      clientId: "id",
      clientSecret: "sec",
      sessionSecret: "sec",
    });
    expect(
      githubAuthConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "sec", SESSION_SECRET: "own" })
        ?.sessionSecret
    ).toBe("own");
  });

  it("asks for private repo access only when the user opts in", () => {
    expect(scopeFor(false)).toBe("read:user");
    expect(scopeFor(true)).toContain("repo");
    expect(hasPrivateAccess("read:user")).toBe(false);
    expect(hasPrivateAccess("read:user,repo")).toBe(true);
    expect(hasPrivateAccess("read:user repo")).toBe(true);
    expect(hasPrivateAccess("public_repo")).toBe(false);

    const url = new URL(
      buildAuthorizeUrl({
        clientId: "id",
        redirectUri: "https://faultline.example/api/auth/github/callback",
        state: "abc",
        includePrivate: false,
      })
    );
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("id");
    expect(url.searchParams.get("state")).toBe("abc");
    expect(url.searchParams.get("scope")).toBe("read:user");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://faultline.example/api/auth/github/callback"
    );
  });

  it("builds the callback address from the request, or from APP_URL when set", () => {
    expect(callbackUrl("http://localhost:3000", {})).toBe(
      "http://localhost:3000/api/auth/github/callback"
    );
    expect(callbackUrl("http://internal:3000", { APP_URL: "https://faultline.example/" })).toBe(
      "https://faultline.example/api/auth/github/callback"
    );
  });
});
