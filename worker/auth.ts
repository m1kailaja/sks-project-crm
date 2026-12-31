import { createRemoteJWKSet, jwtVerify } from "jose";
import type { MiddlewareHandler } from "hono";
import type { AppVariables, Env, Member } from "./types.ts";
import { hashOpaqueToken } from "./passwords.ts";

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function normalizeIssuer(teamDomain: string): string {
  const trimmed = teamDomain.trim().replace(/\/+$/, "");
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function getJwks(issuer: string) {
  const certsUrl = `${issuer}/cdn-cgi/access/certs`;
  let jwks = jwksCache.get(certsUrl);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(certsUrl));
    jwksCache.set(certsUrl, jwks);
  }
  return jwks;
}

export function clearJwksCache(): void {
  jwksCache.clear();
}

function readAccessToken(req: Request): string | null {
  const headerToken = req.headers.get("Cf-Access-Jwt-Assertion");
  if (headerToken && headerToken.trim()) {
    return headerToken.trim();
  }

  const cookieHeader = req.headers.get("Cookie");
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === "CF_Authorization") {
      const value = part.slice(idx + 1).trim();
      if (value) return decodeURIComponent(value);
    }
  }
  return null;
}

function readCookie(req: Request, name: string): string | null {
  const cookieHeader = req.headers.get("Cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1 || part.slice(0, idx).trim() !== name) continue;
    return part.slice(idx + 1).trim() || null;
  }
  return null;
}

export function isLocalRequest(urlStr: string): boolean {
  try {
    const { hostname } = new URL(urlStr);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

export const requireTeamMember: MiddlewareHandler<{
  Bindings: Env;
  Variables: AppVariables;
}> = async (c, next) => {
  const env = c.env;
  const token = readAccessToken(c.req.raw);
  const sessionToken = readCookie(c.req.raw, "teampulse_session");

  if (sessionToken) {
    const tokenHash = await hashOpaqueToken(sessionToken);
    const sessionMember = await env.DB.prepare(
      `SELECT m.id, m.name, m.email, m.username, m.role, m.workspace_id
       FROM sessions s
       INNER JOIN members m ON m.id = s.member_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND m.is_active = 1`
    )
      .bind(tokenHash, new Date().toISOString())
      .first<Member>();

    if (!sessionMember) {
      const secure = new URL(c.req.url).protocol === "https:" ? "; Secure" : "";
      return c.json({ error: "Your session has expired. Please sign in again." }, 401, {
        "Set-Cookie": `teampulse_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`,
      });
    }

    c.set("member", sessionMember);
    c.set("authMode", "password");
    await next();
    return;
  }

  let email: string | null = null;
  let authMode: "access" | "dev" = "access";

  const devBypassAllowed =
    env.DEV_AUTH_BYPASS === "true" && isLocalRequest(c.req.url);

  if (token) {
    if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
      return c.json(
        {
          error:
            "Server misconfiguration: ACCESS_TEAM_DOMAIN and ACCESS_AUD must be set to verify Cloudflare Access tokens.",
        },
        500
      );
    }

    try {
      const issuer = normalizeIssuer(env.ACCESS_TEAM_DOMAIN);
      const jwks = getJwks(issuer);
      const { payload } = await jwtVerify(token, jwks, {
        issuer,
        audience: env.ACCESS_AUD,
      });

      const tokenEmail =
        typeof payload.email === "string" ? payload.email.trim() : "";
      if (!tokenEmail) {
        return c.json(
          { error: "Access token does not include an email claim." },
          401
        );
      }
      email = tokenEmail.toLowerCase();
      authMode = "access";
    } catch {
      return c.json({ error: "Invalid or expired Cloudflare Access token." }, 401);
    }
  } else if (devBypassAllowed) {
    const devHeader = c.req.header("X-Dev-Email")?.trim();
    const candidate = devHeader || "";
    if (!candidate) {
      return c.json(
        { error: "Authentication required. Provide X-Dev-Email explicitly to use local test identity mode." },
        401
      );
    }
    email = candidate.toLowerCase();
    authMode = "dev";
  } else {
    return c.json(
      { error: "Authentication required. Sign in through Cloudflare Access." },
      401
    );
  }

  const member = await env.DB.prepare(
    "SELECT id, name, email, username, role, workspace_id, preferred_language FROM members WHERE LOWER(email) = LOWER(?) AND is_active = 1"
  )
    .bind(email)
    .first<Member>();

  if (!member) {
    return c.json(
      {
        error: "Access denied. Your email is not registered on this team.",
        email,
      },
      403
    );
  }

  c.set("member", member);
  c.set("authMode", authMode);
  await next();
};

export const requirePM: MiddlewareHandler<{
  Bindings: Env;
  Variables: AppVariables;
}> = async (c, next) => {
  const member = c.get("member");
  if (!member || member.role !== "pm") {
    return c.json({ error: "Forbidden. Only a PM can perform this action." }, 403);
  }
  await next();
};
