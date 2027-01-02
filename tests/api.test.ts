import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import {
  app,
  sendClassAttendanceReminders,
  sendDeadlineReminders,
  tomorrowJakarta,
} from "../worker/index.ts";
import { clearJwksCache } from "../worker/auth.ts";
import type { Env } from "../worker/types.ts";
import { createTestD1 } from "./d1-mock.ts";

const TEAM_DOMAIN = "https://example-team.cloudflareaccess.com";
const AUD = "test-access-aud-tag";
const BOOTSTRAP_KEY = "test-bootstrap-key-that-is-at-least-32-characters";

let privateKey: CryptoKey;
let publicJwk: JWK;
let testDb: ReturnType<typeof createTestD1>;

async function signAccessToken(
  email: string,
  opts?: { aud?: string; iss?: string; expiresIn?: string }
): Promise<string> {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "RS256", kid: "test-key-1" })
    .setIssuer(opts?.iss ?? TEAM_DOMAIN)
    .setAudience(opts?.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opts?.expiresIn ?? "1h")
    .sign(privateKey);
}

function makeEnv(overrides?: Partial<Env>): Env {
  return {
    DB: testDb.db,
    ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
    ACCESS_AUD: AUD,
    DEV_AUTH_BYPASS: "false",
    BOOTSTRAP_KEY,
    ...overrides,
  };
}

async function req(
  path: string,
  init: RequestInit = {},
  envOverrides?: Partial<Env>,
  origin = "https://teampulse.example.com"
) {
  return app.request(`${origin}${path}`, init, makeEnv(envOverrides));
}

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  publicJwk = await exportJWK(pair.publicKey);
  publicJwk.kid = "test-key-1";
  publicJwk.use = "sig";
  publicJwk.alg = "RS256";
});

beforeEach(() => {
  clearJwksCache();
  testDb = createTestD1();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url === `${TEAM_DOMAIN}/cdn-cgi/access/certs`) {
      return new Response(JSON.stringify({ keys: [publicJwk] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("Not Found", { status: 404 });
  });
});

afterEach(() => {
  testDb.close();
  vi.unstubAllGlobals();
});

describe("R1: Cloudflare Access auth & team membership", () => {
  it("allows health check without auth", async () => {
    const res = await req("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
  });

  it("rejects missing Access token with 401", async () => {
    const res = await req("/api/me");
    expect(res.status).toBe(401);
  });

  it("rejects invalid audience token with 401", async () => {
    const token = await signAccessToken("alex.pm@team.edu", { aud: "wrong-aud" });
    const res = await req("/api/me", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });
    expect(res.status).toBe(401);
  });

  it("allows a registered team PM via Cf-Access-Jwt-Assertion header", async () => {
    const token = await signAccessToken("alex.pm@team.edu");
    const res = await req("/api/me", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { member: { role: string; email: string }; authMode: string };
    expect(data.member.email).toBe("alex.pm@team.edu");
    expect(data.member.role).toBe("pm");
    expect(data.authMode).toBe("access");
  });

  it("allows a registered member via CF_Authorization cookie", async () => {
    const token = await signAccessToken("maya@team.edu");
    const res = await req("/api/me", {
      headers: { Cookie: `CF_Authorization=${encodeURIComponent(token)}` },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { member: { role: string; email: string } };
    expect(data.member.email).toBe("maya@team.edu");
    expect(data.member.role).toBe("member");
  });

  it("refuses outsider email even with a valid Access JWT (403)", async () => {
    const token = await signAccessToken("outsider@external.com");
    const res = await req("/api/me", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });
    expect(res.status).toBe(403);
    const data = (await res.json()) as { error: string; email: string };
    expect(data.email).toBe("outsider@external.com");
  });

  it("never allows DEV_AUTH_BYPASS on non-localhost origins", async () => {
    const res = await req(
      "/api/me",
      { headers: { "X-Dev-Email": "alex.pm@team.edu" } },
      { DEV_AUTH_BYPASS: "true" },
      "https://production.example.com"
    );
    expect(res.status).toBe(401);
  });

  it("allows DEV_AUTH_BYPASS on localhost for local testing", async () => {
    const res = await req(
      "/api/me",
      { headers: { "X-Dev-Email": "maya@team.edu" } },
      { DEV_AUTH_BYPASS: "true" },
      "http://127.0.0.1:8787"
    );
    expect(res.status).toBe(200);
  });

  it("requires an explicit request header for local dev identity mode", async () => {
    const res = await req(
      "/api/me",
      {},
      {
        DEV_AUTH_BYPASS: "true",
      },
      "http://127.0.0.1:8787"
    );
    expect(res.status).toBe(401);
  });
});

describe("Password auth, workspace setup, and invites", () => {
  let bootstrapCookie: string | null = null;
  beforeEach(() => {
    bootstrapCookie = null;
  });

  const setupPayload = (email: string, workspace_name: string) => ({
    bootstrap_key: BOOTSTRAP_KEY,
    workspace_name,
    name: "Workspace PM",
    email,
    password: "a-very-long-password-123",
  });

  async function createWorkspace(email: string, name: string) {
    if (bootstrapCookie) {
      const username = `${email.split("@")[0]}_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
      const response = await req("/api/admin/workspaces", {
        method: "POST",
        headers: {
          Cookie: bootstrapCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ workspace_name: name }),
      });
      const data = (await response.json()) as { workspace: { id: number } };
      const invite = await req("/api/invites", {
        method: "POST",
        headers: {
          Cookie: bootstrapCookie,
          "X-Workspace-ID": String(data.workspace.id),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Workspace PM", username, role: "pm" }),
      });
      const inviteData = (await invite.json()) as { invite_code: string };
      const registered = await req("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invite_code: inviteData.invite_code,
          password: "a-very-long-password-123",
        }),
      });
      const cookie = registered.headers.get("Set-Cookie")?.split(";")[0];
      return { response, data: { workspace_id: data.workspace.id }, cookie };
    }

    const response = await req("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(setupPayload(email, name)),
    });
    const data = (await response.json()) as { workspace_id: number };
    const cookie = response.headers.get("Set-Cookie")?.split(";")[0];
    bootstrapCookie = cookie ?? null;
    return { response, data, cookie };
  }

  it("requires the private bootstrap key and permanently closes owner setup after first use", async () => {
    const payload = setupPayload("owner@first.test", "First Team");
    const unconfigured = await req("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }, { BOOTSTRAP_KEY: "" });
    expect(unconfigured.status).toBe(503);

    const wrongKey = await req("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, bootstrap_key: "wrong-key-that-is-also-long-enough-to-pass-validation" }),
    });
    expect(wrongKey.status).toBe(403);

    await createWorkspace("owner@first.test", "First Team");
    const reused = await req("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    expect(reused.status).toBe(409);
  });

  it("promotes an existing account to system owner and replaces its password", async () => {
    await testDb.db.prepare(
      "INSERT INTO members (name, email, username, role, workspace_id) VALUES (?, ?, ?, 'member', 1)"
    ).bind("Miki", "miki", "miki").run();

    const response = await req("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bootstrap_key: BOOTSTRAP_KEY,
        workspace_name: "Unused for existing account",
        name: "Miki",
        username: "miki",
        password: "miki-owner-password-123",
      }),
    });
    expect(response.status).toBe(201);
    const result = await req("/api/me", {
      headers: { Cookie: response.headers.get("Set-Cookie")?.split(";")[0] ?? "" },
    });
    expect((await result.json() as { member: { role: string; is_system_admin: number; workspace_id: number } }).member)
      .toMatchObject({ role: "pm", is_system_admin: 1, workspace_id: 1 });

    const login = await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "miki", password: "miki-owner-password-123" }),
    });
    expect(login.status).toBe(200);
  });

  it("creates the first PM, signs in with a hashed password, and rejects invalid credentials", async () => {
    const { response, cookie } = await createWorkspace("owner@first.test", "First Team");
    expect(response.status).toBe(201);
    expect(cookie).toMatch(/^teampulse_session=/);

    const meRes = await req("/api/me", { headers: { Cookie: cookie } });
    expect(meRes.status).toBe(200);
    const me = (await meRes.json()) as { member: { email: string; role: string }; authMode: string; workspace_name: string };
    expect(me.member).toMatchObject({ email: "owner@first.test", role: "pm" });
    expect(me.authMode).toBe("password");
    expect(me.workspace_name).toBe("First Team");

    const badLogin = await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@first.test", password: "wrong-password" }),
    });
    expect(badLogin.status).toBe(401);
  });

  it("creates groups without PM credentials and gives only the system owner virtual PM access", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const created = await req("/api/admin/workspaces", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ workspace_name: "Miki-managed group" }),
    });
    expect(created.status).toBe(201);
    const { workspace } = await created.json() as { workspace: { id: number } };
    const memberCount = await testDb.db.prepare(
      "SELECT COUNT(*) AS count FROM members WHERE workspace_id = ?"
    ).bind(workspace.id).first<{ count: number }>();
    expect(memberCount?.count).toBe(0);

    const contextHeaders = {
      Cookie: owner.cookie!,
      "X-Workspace-ID": String(workspace.id),
    };
    const me = await req("/api/me", { headers: contextHeaders });
    const meData = await me.json() as {
      member: { id: number; workspace_id: number; role: string; is_system_admin: number };
      system_admin_home_workspace_id: number;
    };
    expect(meData).toMatchObject({
      member: { workspace_id: workspace.id, role: "pm", is_system_admin: 1 },
      system_admin_home_workspace_id: owner.data.workspace_id,
    });

    const members = await req("/api/members", { headers: contextHeaders });
    expect((await members.json() as { members: Array<{ name: string; role: string; is_system_admin: number }> }).members)
      .toEqual([expect.objectContaining({ name: "Workspace PM", role: "pm", is_system_admin: 1 })]);

    const project = await req("/api/projects", {
      method: "POST",
      headers: { ...contextHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Owner-managed project" }),
    });
    expect(project.status).toBe(201);
    const projectData = await project.json() as { project: { id: number } };
    expect(await testDb.db.prepare(
      "SELECT workspace_id FROM projects WHERE name = ?"
    ).bind("Owner-managed project").first<{ workspace_id: number }>())
      .toEqual({ workspace_id: workspace.id });
    const assignedToOwner = await req("/api/tasks", {
      method: "POST",
      headers: { ...contextHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: projectData.project.id,
        assignee_ids: [meData.member.id],
        title: "Owner can be assigned in this group",
      }),
    });
    expect(assignedToOwner.status).toBe(201);

    const groupInvite = await req("/api/invites", {
      method: "POST",
      headers: { ...contextHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Group teammate", username: "group_teammate" }),
    });
    const groupInviteCode = (await groupInvite.json() as { invite_code: string }).invite_code;
    const groupMember = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: groupInviteCode, password: "group-member-password-123" }),
    });
    const groupMemberCookie = groupMember.headers.get("Set-Cookie")?.split(";")[0];
    const visibleTeam = await req("/api/members", {
      headers: { Cookie: groupMemberCookie! },
    });
    expect((await visibleTeam.json() as {
      members: Array<{ name: string; role: string; is_system_admin: number }>;
    }).members).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Workspace PM", role: "pm", is_system_admin: 1 }),
      expect.objectContaining({ name: "Group teammate", role: "member", is_system_admin: 0 }),
    ]));
    const visibleProgress = await req("/api/progress", {
      headers: { Cookie: groupMemberCookie! },
    });
    expect((await visibleProgress.json() as {
      members: Array<{ id: number; role: string; is_system_admin: number }>;
    }).members).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: meData.member.id, role: "pm", is_system_admin: 1 }),
    ]));

    const invite = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Regular member", username: "regular_member" }),
    });
    const inviteCode = (await invite.json() as { invite_code: string }).invite_code;
    const joined = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: inviteCode, password: "regular-member-password-123" }),
    });
    const memberCookie = joined.headers.get("Set-Cookie")?.split(";")[0];
    const deniedContext = await req("/api/members", {
      headers: {
        Cookie: memberCookie!,
        "X-Workspace-ID": String(workspace.id),
      },
    });
    expect(deniedContext.status).toBe(403);
  });

  it("throttles repeated bad password attempts", async () => {
    await createWorkspace("owner@first.test", "First Team");
    const login = () =>
      req("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "owner@first.test", password: "wrong-password" }),
      });

    vi.useFakeTimers();
    try {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect((await login()).status).toBe(401);
      }
      expect((await login()).status).toBe(429);
      vi.setSystemTime(new Date(Date.now() + 3 * 60 * 1000 - 1));
      expect((await login()).status).toBe(429);
      vi.setSystemTime(new Date(Date.now() + 1));
      expect((await login()).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it("creates the SKS username roster and lets invitees set their own passwords", async () => {
    const response = await req("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bootstrap_key: BOOTSTRAP_KEY,
        workspace_name: "SKS Project",
        name: "Miki",
        username: "Miki",
        password: "a-very-long-password-123",
        initial_members: [
          { name: "Rio", username: "rio" },
          { name: "Rully", username: "rully" },
          { name: "Farrel", username: "farrel" },
          { name: "Futtuh", username: "futtuh" },
        ],
      }),
    });
    expect(response.status).toBe(201);
    const data = (await response.json()) as {
      invites: Array<{ name: string; username: string; invite_code: string }>;
    };
    expect(data.invites.map((invite) => invite.username)).toEqual([
      "rio", "rully", "farrel", "futtuh",
    ]);

    const joined = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invite_code: data.invites[0].invite_code,
        password: "rio-chooses-own-password-123",
      }),
    });
    expect(joined.status).toBe(201);
    const login = await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "RIO", password: "rio-chooses-own-password-123" }),
    });
    expect(login.status).toBe(200);
  });

  it("creates one-time invite codes, joins the team, and limits data to the member's workspace", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const inviteRes = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "New Teammate", email: "teammate@first.test", role: "member" }),
    });

    expect(inviteRes.status).toBe(201);
    const invite = (await inviteRes.json()) as { invite_code: string };

    const joinRes = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: invite.invite_code, password: "another-long-password-456" }),
    });
    expect(joinRes.status).toBe(201);
    const joinCookie = joinRes.headers.get("Set-Cookie")?.split(";")[0];
    expect(joinCookie).toMatch(/^teampulse_session=/);

    const reusedInvite = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: invite.invite_code, password: "another-long-password-456" }),
    });
    expect(reusedInvite.status).toBe(400);

    const otherOwner = await createWorkspace("owner@second.test", "Second Team");
    expect(otherOwner.response.status).toBe(201);
    const firstProject = await req("/api/projects", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "First team's project" }),
    });
    expect(firstProject.status).toBe(201);

    const otherProjects = await req("/api/projects", {
      headers: { Cookie: otherOwner.cookie! },
    });
    expect(otherProjects.status).toBe(200);
    expect((await otherProjects.json() as { projects: unknown[] }).projects).toHaveLength(0);

    const [otherMembers, otherTasks, otherFiles] = await Promise.all([
      req("/api/members", { headers: { Cookie: otherOwner.cookie! } }),
      req("/api/tasks", { headers: { Cookie: otherOwner.cookie! } }),
      req("/api/files", { headers: { Cookie: otherOwner.cookie! } }),
    ]);
    expect((await otherMembers.json() as { members: unknown[] }).members).toHaveLength(2);
    expect((await otherTasks.json() as { tasks: unknown[] }).tasks).toHaveLength(0);
    expect((await otherFiles.json() as { files: unknown[] }).files).toHaveLength(0);

    const forbiddenCrossWorkspaceDelete = await req("/api/projects/1", {
      method: "DELETE",
      headers: { Cookie: otherOwner.cookie! },
    });
    expect(forbiddenCrossWorkspaceDelete.status).toBe(404);

    const forbiddenCrossWorkspaceTask = await req("/api/tasks", {
      method: "POST",
      headers: { Cookie: otherOwner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: 1, assignee_id: 2, title: "Not allowed" }),
    });
    expect(forbiddenCrossWorkspaceTask.status).toBe(404);
  });

  it("lets only the system owner create isolated workspaces", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const ownerMembers = await req("/api/members", { headers: { Cookie: owner.cookie! } });
    const ownerMember = (await ownerMembers.json() as { members: Array<{ id: number }> }).members[0];
    const invite = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Another PM", username: "another_pm", role: "pm" }),
    });
    const inviteCode = (await invite.json() as { invite_code: string }).invite_code;
    const registered = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: inviteCode, password: "another-long-password-456" }),
    });
    const coPmCookie = registered.headers.get("Set-Cookie")?.split(";")[0]!;
    const demoteOwner = await req(`/api/members/${ownerMember.id}/role`, {
      method: "PATCH",
      headers: { Cookie: coPmCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "member" }),
    });
    expect(demoteOwner.status).toBe(409);
    const removeOwner = await req(`/api/members/${ownerMember.id}`, {
      method: "DELETE",
      headers: { Cookie: coPmCookie },
    });
    expect(removeOwner.status).toBe(409);

    const group = await createWorkspace("owner@second.test", "Second Team");

    const ownerList = await req("/api/admin/workspaces", {
      headers: { Cookie: owner.cookie! },
    });
    expect(ownerList.status).toBe(200);
    expect((await ownerList.json() as { workspaces: Array<{ name: string }> }).workspaces)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ name: "First Team" }),
        expect.objectContaining({ name: "Second Team" }),
      ]));

    const groupAdminAttempt = await req("/api/admin/workspaces", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({
        workspace_name: "Third Team",
        name: "Third PM",
        username: "third_pm",
        password: "a-very-long-password-123",
      }),
    });
    expect(groupAdminAttempt.status).toBe(403);
  });

  it("creates bulk member invites in batches of at most four for PMs and the system owner", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const group = await createWorkspace("owner@second.test", "Second Team");
    const groupHeaders = { Cookie: group.cookie!, "Content-Type": "application/json" };
    const oversizedBatch = await req("/api/invites/bulk", {
      method: "POST",
      headers: groupHeaders,
      body: JSON.stringify({
        members: Array.from({ length: 5 }, (_, index) => ({
          name: `Batch Member ${index + 1}`,
          username: `batch_member_${index + 1}`,
        })),
      }),
    });
    expect(oversizedBatch.status).toBe(400);

    const duplicateNames = await req("/api/invites/bulk", {
      method: "POST",
      headers: groupHeaders,
      body: JSON.stringify({
        members: [
          { name: "First", username: "same_username" },
          { name: "Second", username: "SAME_USERNAME" },
        ],
      }),
    });
    expect(duplicateNames.status).toBe(400);

    const firstBatch = await req("/api/invites/bulk", {
      method: "POST",
      headers: groupHeaders,
      body: JSON.stringify({
        members: Array.from({ length: 4 }, (_, index) => ({
          name: `Batch Member ${index + 1}`,
          username: `batch_member_${index + 1}`,
        })),
      }),
    });
    expect(firstBatch.status).toBe(201);
    const firstBatchData = await firstBatch.json() as {
      invites: Array<{ name: string; username: string; invite_code: string; expires_at: string }>;
    };
    expect(firstBatchData.invites).toHaveLength(4);
    expect(firstBatchData.invites.every((invite) =>
      invite.expires_at === firstBatchData.invites[0].expires_at
    )).toBe(true);

    const laterBatch = await req("/api/invites/bulk", {
      method: "POST",
      headers: groupHeaders,
      body: JSON.stringify({ members: [{ name: "Fifth Member", username: "batch_member_5" }] }),
    });
    expect(laterBatch.status).toBe(201);
    const laterBatchData = await laterBatch.json() as {
      invites: Array<{ invite_code: string }>;
    };

    const adminBatch = await req(`/api/admin/workspaces/${group.data.workspace_id}/invites/bulk`, {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({
        members: [{ name: "Owner-added Member", username: "owner_added_member" }],
      }),
    });
    expect(adminBatch.status).toBe(201);
    const adminBatchData = await adminBatch.json() as {
      invites: Array<{ invite_code: string }>;
    };

    const join = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invite_code: adminBatchData.invites[0].invite_code,
        password: "owner-added-member-password-123",
      }),
    });
    expect(join.status).toBe(201);
    const joinedCookie = join.headers.get("Set-Cookie")?.split(";")[0]!;
    const memberMe = await req("/api/me", { headers: { Cookie: joinedCookie } });
    expect((await memberMe.json() as { member: { workspace_id: number; role: string } }).member)
      .toMatchObject({ workspace_id: group.data.workspace_id, role: "member" });

    const memberCannotBulkInvite = await req("/api/invites/bulk", {
      method: "POST",
      headers: { Cookie: joinedCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ members: [{ name: "Not Allowed", username: "not_allowed" }] }),
    });
    expect(memberCannotBulkInvite.status).toBe(403);

    const groupPmCannotAdminInvite = await req(
      `/api/admin/workspaces/${group.data.workspace_id}/invites/bulk`,
      {
        method: "POST",
        headers: groupHeaders,
        body: JSON.stringify({ members: [{ name: "Not Allowed", username: "not_allowed_2" }] }),
      }
    );
    expect(groupPmCannotAdminInvite.status).toBe(403);

    expect(laterBatchData.invites).toHaveLength(1);
    expect(firstBatchData.invites[0].invite_code).not.toBe(laterBatchData.invites[0].invite_code);
  });

  it("returns combined and group-scoped dashboard data only to the system owner", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const group = await createWorkspace("owner@second.test", "Second Team");
    const archivedGroup = await createWorkspace("owner@third.test", "Archived Team");

    const projectResponse = await req("/api/projects", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Demo project" }),
    });
    expect(projectResponse.status).toBe(201);
    const project = await projectResponse.json() as { project: { id: number } };
    const groupMembersResponse = await req("/api/members", {
      headers: { Cookie: group.cookie! },
    });
    const groupMember = (await groupMembersResponse.json() as {
      members: Array<{ id: number }>;
    }).members[0];
    const taskResponse = await req("/api/tasks", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: project.project.id,
        assignee_ids: [groupMember.id],
        title: "Demo overdue task",
        due_date: "2020-01-01",
      }),
    });
    expect(taskResponse.status).toBe(201);

    const archiveResponse = await req(`/api/admin/workspaces/${archivedGroup.data.workspace_id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie! },
    });
    expect(archiveResponse.status).toBe(200);

    const generalResponse = await req("/api/admin/dashboard?workspace_id=all", {
      headers: { Cookie: owner.cookie! },
    });
    expect(generalResponse.status).toBe(200);
    const general = await generalResponse.json() as {
      workspaces: Array<{ id: number; name: string }>;
      progress: { summary: { total_tasks: number; total_projects: number } };
      tasks: Array<{ title: string; workspace_id: number; workspace_name: string }>;
      projects: Array<{ id: number }>;
    };
    const activeDashboardWorkspaceIds = general.workspaces.map((workspace) => workspace.id);
    expect(activeDashboardWorkspaceIds).toContain(owner.data.workspace_id);
    expect(activeDashboardWorkspaceIds).toContain(group.data.workspace_id);
    expect(activeDashboardWorkspaceIds).not.toContain(archivedGroup.data.workspace_id);
    expect(general.progress.summary).toMatchObject({
      total_tasks: general.tasks.length,
      total_projects: general.projects.length,
    });
    expect(general.tasks).toContainEqual(expect.objectContaining({
      title: "Demo overdue task",
      workspace_id: group.data.workspace_id,
      workspace_name: "Second Team",
    }));

    const groupResponse = await req(
      `/api/admin/dashboard?workspace_id=${group.data.workspace_id}`,
      { headers: { Cookie: owner.cookie! } }
    );
    expect(groupResponse.status).toBe(200);
    const scoped = await groupResponse.json() as {
      workspace_id: number;
      workspaces: Array<{ id: number; name: string }>;
      progress: { summary: { total_tasks: number } };
      tasks: Array<{ title: string }>;
    };
    expect(scoped.workspace_id).toBe(group.data.workspace_id);
    expect(scoped.workspaces).toEqual([{ id: group.data.workspace_id, name: "Second Team" }]);
    expect(scoped.progress.summary.total_tasks).toBe(1);
    expect(scoped.tasks.map((task) => task.title)).toEqual(["Demo overdue task"]);

    const archivedGroupResponse = await req(
      `/api/admin/dashboard?workspace_id=${archivedGroup.data.workspace_id}`,
      { headers: { Cookie: owner.cookie! } }
    );
    expect(archivedGroupResponse.status).toBe(404);
    const forbiddenResponse = await req("/api/admin/dashboard?workspace_id=all", {
      headers: { Cookie: group.cookie! },
    });
    expect(forbiddenResponse.status).toBe(403);
  });

  it("lets the system owner manage group accounts and all Vaults while preserving archived data", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const group = await createWorkspace("owner@second.test", "Second Team");

    const renameGroup = await req(`/api/admin/workspaces/${group.data.workspace_id}`, {
      method: "PATCH",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Second Team Renamed" }),
    });
    expect(renameGroup.status).toBe(200);

    const groupFileResponse = await req("/api/files", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Group-only Vault item",
        drive_url: "https://drive.google.com/file/d/group-item/view",
      }),
    });
    expect(groupFileResponse.status).toBe(201);
    const groupFile = await groupFileResponse.json() as { file: { id: number } };

    const globalFiles = await req("/api/files?workspace_id=all", {
      headers: { Cookie: owner.cookie! },
    });
    expect(globalFiles.status).toBe(200);
    expect((await globalFiles.json() as {
      files: Array<{ title: string; workspace_name: string }>;
    }).files).toContainEqual(expect.objectContaining({
      title: "Group-only Vault item",
      workspace_name: "Second Team Renamed",
    }));

    const forbiddenGlobalFiles = await req("/api/files?workspace_id=all", {
      headers: { Cookie: group.cookie! },
    });
    expect(forbiddenGlobalFiles.status).toBe(403);

    const ownerAddedFile = await req("/api/files", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({
        workspace_id: group.data.workspace_id,
        title: "Owner-added group Vault item",
        drive_url: "https://drive.google.com/file/d/owner-item/view",
      }),
    });
    expect(ownerAddedFile.status).toBe(201);
    const ownerAdded = await ownerAddedFile.json() as { file: { id: number } };
    const crossWorkspaceEdit = await req(`/api/files/${groupFile.file.id}`, {
      method: "PATCH",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Updated from owner Vault" }),
    });
    expect(crossWorkspaceEdit.status).toBe(200);
    const crossWorkspaceDelete = await req(`/api/files/${ownerAdded.file.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie! },
    });
    expect(crossWorkspaceDelete.status).toBe(200);
    const activeGroupVaultDelete = await req(
      `/api/admin/workspaces/${group.data.workspace_id}/vault`,
      { method: "DELETE", headers: { Cookie: owner.cookie! } }
    );
    expect(activeGroupVaultDelete.status).toBe(409);
    const pmGroupVaultDelete = await req(
      `/api/admin/workspaces/${group.data.workspace_id}/vault`,
      { method: "DELETE", headers: { Cookie: group.cookie! } }
    );
    expect(pmGroupVaultDelete.status).toBe(403);

    const crossWorkspaceCreate = await req("/api/files", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({
        workspace_id: owner.data.workspace_id,
        title: "Forbidden cross-workspace file",
        drive_url: "https://drive.google.com/file/d/forbidden/view",
      }),
    });
    expect(crossWorkspaceCreate.status).toBe(403);

    const invite = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Temporary Member", username: "temporary_member" }),
    });
    const inviteCode = (await invite.json() as { invite_code: string }).invite_code;
    const joined = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: inviteCode, password: "temporary-member-password-123" }),
    });
    const memberCookie = joined.headers.get("Set-Cookie")?.split(";")[0]!;
    const adminMembers = await req(`/api/admin/workspaces/${group.data.workspace_id}/members`, {
      headers: { Cookie: owner.cookie! },
    });
    const member = (await adminMembers.json() as {
      members: Array<{ id: number; username: string }>;
    }).members.find((entry) => entry.username === "temporary_member")!;

    const editedMember = await req(`/api/admin/members/${member.id}`, {
      method: "PATCH",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Renamed Member", username: "renamed_member", role: "pm" }),
    });
    expect(editedMember.status).toBe(200);
    expect((await editedMember.json() as { member: { name: string; username: string; role: string } }).member)
      .toMatchObject({ name: "Renamed Member", username: "renamed_member", role: "pm" });
    const oldUsernameLogin = await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "temporary_member", password: "temporary-member-password-123" }),
    });
    expect(oldUsernameLogin.status).toBe(401);
    const updatedUsernameLogin = await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "renamed_member", password: "temporary-member-password-123" }),
    });
    expect(updatedUsernameLogin.status).toBe(200);

    const deletedMember = await req(`/api/admin/members/${member.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie! },
    });
    expect(deletedMember.status).toBe(200);
    expect((await req("/api/me", { headers: { Cookie: memberCookie } })).status).toBe(401);

    const protectedOwnerGroup = await req(`/api/admin/workspaces/${owner.data.workspace_id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie! },
    });
    expect(protectedOwnerGroup.status).toBe(409);

    const archivedGroup = await req(`/api/admin/workspaces/${group.data.workspace_id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie! },
    });
    expect(archivedGroup.status).toBe(200);
    expect((await req("/api/me", { headers: { Cookie: group.cookie! } })).status).toBe(401);

    const archivedVault = await req(`/api/files?workspace_id=${group.data.workspace_id}`, {
      headers: { Cookie: owner.cookie! },
    });
    expect((await archivedVault.json() as {
      files: Array<{ title: string; workspace_name: string }>;
    }).files).toContainEqual(expect.objectContaining({
      title: "Updated from owner Vault",
      workspace_name: "Second Team Renamed",
    }));
    const deleteArchivedVault = await req(
      `/api/admin/workspaces/${group.data.workspace_id}/vault`,
      { method: "DELETE", headers: { Cookie: owner.cookie! } }
    );
    expect(deleteArchivedVault.status).toBe(200);
    expect(await deleteArchivedVault.json()).toMatchObject({
      deleted: true,
      id: group.data.workspace_id,
      deleted_count: 1,
    });
    const emptiedVault = await req(`/api/files?workspace_id=${group.data.workspace_id}`, {
      headers: { Cookie: owner.cookie! },
    });
    expect((await emptiedVault.json() as { files: unknown[] }).files).toHaveLength(0);
    const workspacesAfterVaultDelete = await req("/api/admin/workspaces", {
      headers: { Cookie: owner.cookie! },
    });
    expect((await workspacesAfterVaultDelete.json() as {
      workspaces: Array<{
        id: number;
        archived_at: string | null;
        vault_file_count: number;
      }>;
    }).workspaces).toContainEqual(expect.objectContaining({
      id: group.data.workspace_id,
      vault_file_count: 0,
    }));
    const memberGlobalFilesAfterArchive = await req("/api/files?workspace_id=all", {
      headers: { Cookie: group.cookie! },
    });
    expect(memberGlobalFilesAfterArchive.status).toBe(401);
  });

  it("preserves task history by blocking permanent deletion of a primary assignee", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const group = await createWorkspace("owner@second.test", "Second Team");
    const invite = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Assigned Member", username: "assigned_member" }),
    });
    const inviteCode = (await invite.json() as { invite_code: string }).invite_code;
    await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: inviteCode, password: "assigned-member-password-123" }),
    });
    const memberResponse = await req(`/api/admin/workspaces/${group.data.workspace_id}/members`, {
      headers: { Cookie: owner.cookie! },
    });
    const target = (await memberResponse.json() as {
      members: Array<{ id: number; username: string }>;
    }).members.find((member) => member.username === "assigned_member")!;

    const projectResponse = await req("/api/projects", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Keep member history" }),
    });
    const project = await projectResponse.json() as { project: { id: number } };
    const taskResponse = await req("/api/tasks", {
      method: "POST",
      headers: { Cookie: group.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: project.project.id,
        assignee_ids: [target.id],
        title: "Keep this assigned task",
      }),
    });
    expect(taskResponse.status).toBe(201);

    const deletion = await req(`/api/admin/members/${target.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie! },
    });
    expect(deletion.status).toBe(409);
    expect((await deletion.json() as { error: string }).error)
      .toContain("Reassign this member's primary tasks");

    const activeMembers = await req(`/api/admin/workspaces/${group.data.workspace_id}/members`, {
      headers: { Cookie: owner.cookie! },
    });
    expect((await activeMembers.json() as { members: Array<{ id: number }> }).members)
      .toContainEqual(expect.objectContaining({ id: target.id }));
  });

  it("lets a PM issue a one-time reset and revokes existing sessions", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const inviteRes = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "New Teammate", email: "teammate@first.test", role: "member" }),
    });
    const invite = (await inviteRes.json()) as { invite_code: string };
    const registerRes = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: invite.invite_code, password: "another-long-password-456" }),
    });
    const memberCookie = registerRes.headers.get("Set-Cookie")?.split(";")[0];

    const memberRes = await req("/api/members", { headers: { Cookie: owner.cookie! } });
    const memberData = (await memberRes.json()) as { members: Array<{ id: number; email: string }> };
    const target = memberData.members.find((member) => member.email === "teammate@first.test")!;
    const resetRes = await req(`/api/members/${target.id}/password-reset`, {
      method: "POST",
      headers: { Cookie: owner.cookie! },
    });
    expect(resetRes.status).toBe(201);
    const reset = (await resetRes.json()) as { reset_code: string };
    const passwordRes = await req("/api/auth/password-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reset_code: reset.reset_code, password: "brand-new-password-789" }),
    });
    expect(passwordRes.status).toBe(200);
    expect((await req("/api/me", { headers: { Cookie: memberCookie! } })).status).toBe(401);

    const loginRes = await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "teammate@first.test", password: "brand-new-password-789" }),
    });
    expect(loginRes.status).toBe(200);
    const reusedReset = await req("/api/auth/password-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reset_code: reset.reset_code, password: "another-new-password-000" }),
    });
    expect(reusedReset.status).toBe(400);
  });

  it("limits member profile edits to a PM and rejects duplicate or cross-workspace usernames", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const inviteFirst = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "First Teammate", username: "firstmate" }),
    });
    const firstInvite = await inviteFirst.json() as { invite_code: string };
    await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: firstInvite.invite_code, password: "firstmate-password-123" }),
    });
    const inviteSecond = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Second Teammate", username: "secondmate" }),
    });
    const secondInvite = await inviteSecond.json() as { invite_code: string };
    await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: secondInvite.invite_code, password: "secondmate-password-123" }),
    });

    const members = await req("/api/members", { headers: { Cookie: owner.cookie! } });
    const memberList = await members.json() as { members: Array<{ id: number; username: string }> };
    const firstMate = memberList.members.find((member) => member.username === "firstmate")!;
    const secondMate = memberList.members.find((member) => member.username === "secondmate")!;

    const edited = await req(`/api/members/${firstMate.id}`, {
      method: "PATCH",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Updated Teammate", username: "updatedmate" }),
    });
    expect(edited.status).toBe(200);
    expect((await edited.json() as { member: { name: string; username: string } }).member)
      .toMatchObject({ name: "Updated Teammate", username: "updatedmate" });

    const duplicate = await req(`/api/members/${firstMate.id}`, {
      method: "PATCH",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Updated Teammate", username: secondMate.username }),
    });
    expect(duplicate.status).toBe(409);

    const memberCookie = (await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "secondmate", password: "secondmate-password-123" }),
    })).headers.get("Set-Cookie")?.split(";")[0];
    const forbidden = await req(`/api/members/${firstMate.id}`, {
      method: "PATCH",
      headers: { Cookie: memberCookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nope", username: "nope" }),
    });
    expect(forbidden.status).toBe(403);

    const otherOwner = await createWorkspace("owner@second.test", "Second Team");
    const otherMembers = await req("/api/members", { headers: { Cookie: otherOwner.cookie! } });
    const otherOwnerId = (await otherMembers.json() as {
      members: Array<{ id: number; is_system_admin: number }>;
    }).members.find((member) => member.is_system_admin !== 1)!.id;
    const crossWorkspace = await req(`/api/members/${otherOwnerId}`, {
      method: "PATCH",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Cross Workspace", username: "crossworkspace" }),
    });
    expect(crossWorkspace.status).toBe(404);
  });

  it("deactivates members, revokes sessions, and preserves their assigned task history", async () => {
    const owner = await createWorkspace("owner@first.test", "First Team");
    const inviteRes = await req("/api/invites", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "History Member", username: "historymember" }),
    });
    const invite = await inviteRes.json() as { invite_code: string };
    const joinRes = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: invite.invite_code, password: "history-member-password-123" }),
    });
    const memberCookie = joinRes.headers.get("Set-Cookie")?.split(";")[0]!;
    const membersRes = await req("/api/members", { headers: { Cookie: owner.cookie! } });
    const target = (await membersRes.json() as { members: Array<{ id: number; username: string }> })
      .members.find((member) => member.username === "historymember")!;

    const promote = await req(`/api/members/${target.id}/role`, {
      method: "PATCH",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "pm" }),
    });
    expect(promote.status).toBe(200);

    const projectRes = await req("/api/projects", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "History project" }),
    });
    const project = await projectRes.json() as { project: { id: number } };
    const taskRes = await req("/api/tasks", {
      method: "POST",
      headers: { Cookie: owner.cookie!, "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: project.project.id, assignee_ids: [target.id], title: "Keep this history" }),
    });
    expect(taskRes.status).toBe(201);
    const task = await taskRes.json() as { task: { id: number } };

    const ownerMe = await req("/api/me", { headers: { Cookie: owner.cookie! } });
    const ownerId = (await ownerMe.json() as { member: { id: number } }).member.id;
    const selfRemoval = await req(`/api/members/${ownerId}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie! },
    });
    expect(selfRemoval.status).toBe(409);
    const removed = await req(`/api/members/${target.id}`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie! },
    });
    expect(removed.status).toBe(200);
    expect((await req("/api/me", { headers: { Cookie: memberCookie } })).status).toBe(401);

    const activeMembers = await req("/api/members", { headers: { Cookie: owner.cookie! } });
    const activeMemberList = await activeMembers.json() as { members: Array<{ id: number; role: string }> };
    expect(activeMemberList.members).toHaveLength(1);
    expect(activeMemberList.members[0]).toMatchObject({ id: ownerId, role: "pm" });
    const tasks = await req("/api/tasks", { headers: { Cookie: owner.cookie! } });
    expect((await tasks.json() as { tasks: Array<{ id: number; assignee_id: number }> }).tasks)
      .toContainEqual(expect.objectContaining({ id: task.task.id, assignee_id: target.id }));

    const inactiveLogin = await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "historymember", password: "history-member-password-123" }),
    });
    expect(inactiveLogin.status).toBe(401);
  });
});

describe("R2: Projects API & role checks", () => {
  it("allows PM promotion/demotion but never demotes the final PM", async () => {
    const alexToken = await signAccessToken("alex.pm@team.edu");
    const mayaToken = await signAccessToken("maya@team.edu");
    const promote = await req("/api/members/2/role", {
      method: "PATCH",
      headers: { "Cf-Access-Jwt-Assertion": alexToken, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "pm" }),
    });
    expect(promote.status).toBe(200);
    expect((await promote.json() as { member: { role: string } }).member.role).toBe("pm");

    const demoteOriginal = await req("/api/members/1/role", {
      method: "PATCH",
      headers: { "Cf-Access-Jwt-Assertion": alexToken, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "member" }),
    });
    expect(demoteOriginal.status).toBe(200);
    const demoteFinal = await req("/api/members/2/role", {
      method: "PATCH",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "member" }),
    });
    expect(demoteFinal.status).toBe(409);
  });

  it("PM can create and delete projects while preserving vault files", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const createRes = await req("/api/projects", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "AI Study Buddy",
        semester: "Spring 2027",
        deadline: "2027-04-20",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { project: { id: number; name: string } };
    expect(created.project.name).toBe("AI Study Buddy");

    // Delete seeded project 4 (Smart Transit Archive) which has tasks AND vault files
    const delRes = await req("/api/projects/4", {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    expect(delRes.status).toBe(200);

    // Vault files should still exist with project_id = null
    const filesRes = await req("/api/files?q=Smart%20Transit", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    const filesData = (await filesRes.json()) as { files: Array<{ project_id: number | null }> };
    expect(filesData.files.length).toBeGreaterThan(0);
    expect(filesData.files[0].project_id).toBeNull();
  });

  it("Member cannot create or delete projects (403)", async () => {
    const memberToken = await signAccessToken("maya@team.edu");
    const postRes = await req("/api/projects", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": memberToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Unauthorized Project" }),
    });
    expect(postRes.status).toBe(403);

    const delRes = await req("/api/projects/1", {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": memberToken },
    });
    expect(delRes.status).toBe(403);
  });
});

describe("R3 & R4: Tasks API & permission checks", () => {
  it("PM assigns a task and it appears in the assignee's queue", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const mayaToken = await signAccessToken("maya@team.edu");

    const createRes = await req("/api/tasks", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        project_id: 1,
        assignee_id: 2,
        title: "Write final unit tests",
        due_date: "2027-01-15",
      }),
    });
    expect(createRes.status).toBe(201);

    const mineRes = await req("/api/tasks?mine=true", {
      headers: { "Cf-Access-Jwt-Assertion": mayaToken },
    });
    expect(mineRes.status).toBe(200);
    const mineData = (await mineRes.json()) as { tasks: Array<{ title: string; status: string }> };
    expect(mineData.tasks.some((t) => t.title === "Write final unit tests" && t.status === "todo")).toBe(true);
  });

  it("uses a project's course list for tasks and filters Vault links by course", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const headers = {
      "Cf-Access-Jwt-Assertion": pmToken,
      "Content-Type": "application/json",
    };
    const projectRes = await req("/api/projects", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "Semester 4 Course Catalog",
        semester: "Semester 4",
        courses: ["Web Programming 2", "web programming 2", "Database Systems"],
      }),
    });
    expect(projectRes.status).toBe(201);
    const createdProject = (await projectRes.json()) as {
      project: { id: number; courses: string[] };
    };
    expect(createdProject.project.courses).toEqual(["Web Programming 2", "Database Systems"]);

    const projectsRes = await req("/api/projects", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    const projectsData = (await projectsRes.json()) as {
      projects: Array<{ id: number; courses: string[] }>;
    };
    expect(projectsData.projects.find((project) => project.id === createdProject.project.id)?.courses)
      .toEqual(["Web Programming 2", "Database Systems"]);

    const taskRes = await req("/api/tasks", {
      method: "POST",
      headers,
      body: JSON.stringify({
        project_id: createdProject.project.id,
        assignee_id: 2,
        title: "Build course dropdown",
        matkul: "Web Programming 2",
        description: "Use the selected project's course list.",
      }),
    });
    expect(taskRes.status).toBe(201);
    const createdTask = (await taskRes.json()) as {
      task: { id: number; matkul: string; description: string };
    };
    expect(createdTask.task).toMatchObject({
      matkul: "Web Programming 2",
      description: "Use the selected project's course list.",
    });

    const tasksRes = await req(`/api/tasks?project_id=${createdProject.project.id}`, {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    const tasksData = (await tasksRes.json()) as {
      tasks: Array<{ id: number; description: string | null }>;
    };
    expect(tasksData.tasks.find((task) => task.id === createdTask.task.id)?.description)
      .toBe("Use the selected project's course list.");

    const invalidTaskRes = await req("/api/tasks", {
      method: "POST",
      headers,
      body: JSON.stringify({
        project_id: createdProject.project.id,
        assignee_id: 2,
        title: "Invalid course",
        matkul: "Course not in this project",
      }),
    });
    expect(invalidTaskRes.status).toBe(400);

    const invalidFileRes = await req("/api/files", {
      method: "POST",
      headers,
      body: JSON.stringify({
        project_id: createdProject.project.id,
        title: "Wrong course link",
        matkul: "Course not in this project",
        drive_url: "https://drive.google.com/file/d/wrong-course/view",
      }),
    });
    expect(invalidFileRes.status).toBe(400);

    const fileRes = await req("/api/files", {
      method: "POST",
      headers,
      body: JSON.stringify({
        project_id: createdProject.project.id,
        title: "Course lecture notes",
        matkul: "Web Programming 2",
        drive_url: "https://drive.google.com/file/d/course-notes/view",
      }),
    });
    expect(fileRes.status).toBe(201);
    const filteredFilesRes = await req(
      `/api/files?project_id=${createdProject.project.id}&matkul=Web%20Programming%202`,
      { headers: { "Cf-Access-Jwt-Assertion": pmToken } }
    );
    const filteredFiles = (await filteredFilesRes.json()) as {
      files: Array<{ title: string }>;
    };
    expect(filteredFiles.files.map((file) => file.title)).toContain("Course lecture notes");
  });

  it("shares one task across assignees and lets any assignee update its shared status", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const mayaToken = await signAccessToken("maya@team.edu");
    const noahToken = await signAccessToken("noah@team.edu");
    const sofiaToken = await signAccessToken("sofia@team.edu");
    const createRes = await req("/api/tasks", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        project_id: 1,
        assignee_ids: [2, 3],
        title: "Shared design review",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { task: { id: number; assignee_ids: number[] } };
    expect(created.task.assignee_ids).toEqual([2, 3]);

    const [mayaTasks, noahTasks] = await Promise.all([
      req("/api/tasks?mine=true", { headers: { "Cf-Access-Jwt-Assertion": mayaToken } }),
      req("/api/tasks?mine=true", { headers: { "Cf-Access-Jwt-Assertion": noahToken } }),
    ]);
    expect((await mayaTasks.json() as { tasks: Array<{ id: number }> }).tasks.some((task) => task.id === created.task.id)).toBe(true);
    expect((await noahTasks.json() as { tasks: Array<{ id: number }> }).tasks.some((task) => task.id === created.task.id)).toBe(true);

    const statusRes = await req(`/api/tasks/${created.task.id}`, {
      method: "PATCH",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "doing" }),
    });
    expect(statusRes.status).toBe(200);
    const forbiddenRes = await req(`/api/tasks/${created.task.id}`, {
      method: "PATCH",
      headers: { "Cf-Access-Jwt-Assertion": sofiaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "done" }),
    });
    expect(forbiddenRes.status).toBe(403);
    const refreshedNoah = await req("/api/tasks?mine=true", { headers: { "Cf-Access-Jwt-Assertion": noahToken } });
    expect((await refreshedNoah.json() as { tasks: Array<{ id: number; status: string }> }).tasks.find((task) => task.id === created.task.id)?.status).toBe("doing");
  });

  it("keeps help threads private to their two participants and supports replies/resolution", async () => {
    const mayaToken = await signAccessToken("maya@team.edu");
    const noahToken = await signAccessToken("noah@team.edu");
    const sofiaToken = await signAccessToken("sofia@team.edu");
    const created = await req("/api/help-requests", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ recipient_id: 3, task_id: 8, message: "Can you review this task?" }),
    });
    expect(created.status).toBe(201);
    const { id } = await created.json() as { id: number };

    const [recipientView, unrelatedView] = await Promise.all([
      req("/api/help-requests", { headers: { "Cf-Access-Jwt-Assertion": noahToken } }),
      req("/api/help-requests", { headers: { "Cf-Access-Jwt-Assertion": sofiaToken } }),
    ]);
    const threads = (await recipientView.json() as { requests: Array<{ id: number; messages: unknown[] }> }).requests;
    expect(threads.find((thread) => thread.id === id)?.messages).toHaveLength(1);
    expect((await unrelatedView.json() as { requests: unknown[] }).requests).toHaveLength(0);

    const forbiddenReply = await req(`/api/help-requests/${id}/messages`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": sofiaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Private?" }),
    });
    expect(forbiddenReply.status).toBe(404);
    const reply = await req(`/api/help-requests/${id}/messages`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": noahToken, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Sure, let's pair." }),
    });
    expect(reply.status).toBe(201);
    const beforeResolveView = await req("/api/help-requests", { headers: { "Cf-Access-Jwt-Assertion": mayaToken } });
    expect((await beforeResolveView.json() as { requests: Array<{ id: number; status: string; messages: unknown[] }> }).requests.find((thread) => thread.id === id)).toMatchObject({ status: "open", messages: [{}, {}] });
    const resolve = await req(`/api/help-requests/${id}`, {
      method: "PATCH",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "resolved" }),
    });
    expect(resolve.status).toBe(200);
    const finalView = await req("/api/help-requests", { headers: { "Cf-Access-Jwt-Assertion": mayaToken } });
    expect((await finalView.json() as { requests: Array<{ id: number; status: string; messages: unknown[] }> }).requests.find((thread) => thread.id === id)).toBeUndefined();
  });

  it("members must request review before a PM can mark their task Done", async () => {
    const mayaToken = await signAccessToken("maya@team.edu");
    // Task 8 belongs to Maya (id=2) and starts as 'todo'
    const doingRes = await req("/api/tasks/8", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "doing" }),
    });
    expect(doingRes.status).toBe(200);

    const directDoneRes = await req("/api/tasks/8", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: "done",
        proof_url: "https://github.com/team/capstone/pull/99",
      }),
    });
    expect(directDoneRes.status).toBe(200);

    const backToDoingRes = await req("/api/tasks/8", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "doing" }),
    });
    expect(backToDoingRes.status).toBe(200);

    const submitRes = await req("/api/tasks/8/review", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "submit",
        proof_url: "https://github.com/team/capstone/pull/99",
      }),
    });
    expect(submitRes.status).toBe(200);
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const reviewQueue = await req("/api/tasks", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    const queuedTask = (await reviewQueue.json() as {
      tasks: Array<{ id: number; status: string; review_status: string; proof_url: string }>;
    }).tasks.find((task) => task.id === 8);
    expect(queuedTask).toMatchObject({
      status: "doing",
      review_status: "pending",
      proof_url: "https://github.com/team/capstone/pull/99",
    });

    const nonPmApproval = await req("/api/tasks/8/review", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    });
    expect(nonPmApproval.status).toBe(403);

    const approval = await req("/api/tasks/8/review", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": pmToken, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    });
    expect(approval.status).toBe(200);
    const doneTasksRes = await req("/api/tasks", {
      headers: { "Cf-Access-Jwt-Assertion": mayaToken },
    });
    const doneTask = (await doneTasksRes.json() as {
      tasks: Array<{ id: number; status: string; review_status: string }>;
    }).tasks.find((task) => task.id === 8);
    expect(doneTask).toMatchObject({ status: "done", review_status: "approved" });

    // Member CAN reopen their own Done task
    const reopenMemberRes = await req("/api/tasks/8", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "doing" }),
    });
    expect(reopenMemberRes.status).toBe(200);

    // PM CAN move task back to Done
    const reopenPmRes = await req("/api/tasks/8", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "done" }),
    });
    expect(reopenPmRes.status).toBe(200);
  });

  it("adds task Matkul and syncs each review submission into one Vault item", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const mayaToken = await signAccessToken("maya@team.edu");
    const sofiaToken = await signAccessToken("sofia@team.edu");
    const createRes = await req("/api/tasks", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": pmToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: 1,
        assignee_ids: [2],
        title: "PT 8 Final Report",
        matkul: "Web Programming 2",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json() as { task: { id: number; matkul: string } };
    expect(created.task.matkul).toBe("Web Programming 2");

    const forbiddenSubmit = await req(`/api/tasks/${created.task.id}/review`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": sofiaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submit" }),
    });
    expect(forbiddenSubmit.status).toBe(403);

    const firstSubmit = await req(`/api/tasks/${created.task.id}/review`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "submit",
        proof_url: "https://drive.google.com/file/d/pt8-first/view",
      }),
    });
    expect(firstSubmit.status).toBe(200);

    const initialVaultSearch = await req("/api/files?q=PT8", {
      headers: { "Cf-Access-Jwt-Assertion": mayaToken },
    });
    const initialVaultFiles = (await initialVaultSearch.json() as {
      files: Array<{ title: string; matkul: string; drive_url: string }>;
    }).files;
    expect(initialVaultFiles).toHaveLength(1);
    expect(initialVaultFiles[0]).toMatchObject({
      title: "PT 8 Final Report",
      matkul: "Web Programming 2",
      drive_url: "https://drive.google.com/file/d/pt8-first/view",
    });

    const requestChanges = await req(`/api/tasks/${created.task.id}/review`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": pmToken, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request_changes" }),
    });
    expect(requestChanges.status).toBe(400);

    const requestWithFeedback = await req(`/api/tasks/${created.task.id}/review`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": pmToken, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request_changes", comment: "Please include the test results." }),
    });
    expect(requestWithFeedback.status).toBe(200);

    const rejectedTasks = await req("/api/tasks?mine=true", {
      headers: { "Cf-Access-Jwt-Assertion": mayaToken },
    });
    expect((await rejectedTasks.json() as {
      tasks: Array<{ id: number; review_status: string; review_comment: string | null }>;
    }).tasks.find((task) => task.id === created.task.id)).toMatchObject({
      review_status: "rejected",
      review_comment: "Please include the test results.",
    });

    const resubmit = await req(`/api/tasks/${created.task.id}/review`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "submit",
        proof_url: "https://drive.google.com/file/d/pt8-revised/view",
      }),
    });
    expect(resubmit.status).toBe(200);
    const revisedVaultSearch = await req("/api/files?q=PT8", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    const revisedVaultFiles = (await revisedVaultSearch.json() as {
      files: Array<{ title: string; drive_url: string }>;
    }).files;
    expect(revisedVaultFiles).toHaveLength(1);
    expect(revisedVaultFiles[0].drive_url).toBe("https://drive.google.com/file/d/pt8-revised/view");

    const approval = await req(`/api/tasks/${created.task.id}/review`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": pmToken, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    });
    expect(approval.status).toBe(200);
  });

  it("persists language preferences and scopes push subscriptions to the signed-in member", async () => {
    const mayaToken = await signAccessToken("maya@team.edu");
    const sofiaToken = await signAccessToken("sofia@team.edu");
    const env = {
      VAPID_PUBLIC_KEY: "public-test-key",
      VAPID_PRIVATE_KEY: "private-test-key",
      VAPID_SUBJECT: "mailto:push@example.test",
    };

    const languageRes = await req("/api/preferences/language", {
      method: "PATCH",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ language: "en" }),
    });
    expect(languageRes.status).toBe(200);
    const meRes = await req("/api/me", {
      headers: { "Cf-Access-Jwt-Assertion": mayaToken },
    });
    expect((await meRes.json() as { member: { preferred_language: string } }).member.preferred_language)
      .toBe("en");

    const endpoint = "https://fcm.googleapis.com/subscription/opaque";
    const otherDeviceEndpoint = "https://fcm.googleapis.com/subscription/other-device";
    const settingsBefore = await req("/api/notifications/push-settings", {
      headers: { "Cf-Access-Jwt-Assertion": mayaToken },
    }, env);
    expect(await settingsBefore.json()).toMatchObject({
      configured: true,
      public_key: "public-test-key",
      device_subscribed: false,
    });

    const invalidSettingsEndpoint = await req(
      "/api/notifications/push-settings?endpoint=https%3A%2F%2F127.0.0.1%2Finternal",
      { headers: { "Cf-Access-Jwt-Assertion": mayaToken } },
      env
    );
    expect(invalidSettingsEndpoint.status).toBe(400);

    const unsafeEndpoint = await req("/api/notifications/push-subscription", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: "https://127.0.0.1/internal",
        keys: { p256dh: "p".repeat(65), auth: "a".repeat(24) },
      }),
    }, env);
    expect(unsafeEndpoint.status).toBe(400);

    const saveRes = await req("/api/notifications/push-subscription", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh: "p".repeat(65), auth: "a".repeat(24) },
      }),
    }, env);
    expect(saveRes.status).toBe(201);

    const saveOtherDeviceRes = await req("/api/notifications/push-subscription", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: otherDeviceEndpoint,
        keys: { p256dh: "r".repeat(65), auth: "c".repeat(24) },
      }),
    }, env);
    expect(saveOtherDeviceRes.status).toBe(201);

    const currentDeviceSettings = await req(
      `/api/notifications/push-settings?endpoint=${encodeURIComponent(endpoint)}`,
      { headers: { "Cf-Access-Jwt-Assertion": mayaToken } },
      env
    );
    expect((await currentDeviceSettings.json() as { device_subscribed: boolean }).device_subscribed)
      .toBe(true);

    const otherDeviceSettings = await req(
      `/api/notifications/push-settings?endpoint=${encodeURIComponent("https://fcm.googleapis.com/subscription/not-registered")}`,
      { headers: { "Cf-Access-Jwt-Assertion": mayaToken } },
      env
    );
    expect((await otherDeviceSettings.json() as { device_subscribed: boolean }).device_subscribed)
      .toBe(false);

    const otherMemberClaim = await req("/api/notifications/push-subscription", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": sofiaToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh: "q".repeat(65), auth: "b".repeat(24) },
      }),
    }, env);
    expect(otherMemberClaim.status).toBe(409);

    const otherMemberDelete = await req("/api/notifications/push-subscription", {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": sofiaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    }, env);
    expect(otherMemberDelete.status).toBe(409);
    const stillSubscribed = await req(
      `/api/notifications/push-settings?endpoint=${encodeURIComponent(endpoint)}`,
      { headers: { "Cf-Access-Jwt-Assertion": mayaToken } },
      env
    );
    expect((await stillSubscribed.json() as { device_subscribed: boolean }).device_subscribed).toBe(true);

    const deleteRes = await req("/api/notifications/push-subscription", {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    }, env);
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toMatchObject({ unsubscribed: true });

    const settingsAfter = await req(
      `/api/notifications/push-settings?endpoint=${encodeURIComponent(endpoint)}`,
      { headers: { "Cf-Access-Jwt-Assertion": mayaToken } },
      env
    );
    expect((await settingsAfter.json() as { device_subscribed: boolean }).device_subscribed).toBe(false);
    const otherDeviceStillSubscribed = await req(
      `/api/notifications/push-settings?endpoint=${encodeURIComponent(otherDeviceEndpoint)}`,
      { headers: { "Cf-Access-Jwt-Assertion": mayaToken } },
      env
    );
    expect((await otherDeviceStillSubscribed.json() as { device_subscribed: boolean }).device_subscribed)
      .toBe(true);
  });

  it("calculates tomorrow in Jakarta time and skips cron work without configured VAPID keys", async () => {
    expect(tomorrowJakarta(new Date("2025-01-01T17:30:00.000Z"))).toBe("2025-01-03");
    expect(tomorrowJakarta(new Date("2025-01-02T16:30:00.000Z"))).toBe("2025-01-03");
    await expect(sendDeadlineReminders(makeEnv(), new Date("2025-01-02T02:00:00.000Z")))
      .resolves.toBeUndefined();
  });

  it("sends and deduplicates a scheduled H-1 push reminder", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const publicJwk = publicKey.export({ format: "jwk" });
    const privateJwk = privateKey.export({ format: "jwk" });
    const publicBytes = Buffer.concat([
      Buffer.from([4]),
      Buffer.from(publicJwk.x!, "base64url"),
      Buffer.from(publicJwk.y!, "base64url"),
    ]);
    const serverPublicKey = publicBytes.toString("base64url");
    const endpoint = "https://fcm.googleapis.com/subscription/scheduled";
    await testDb.db.prepare(
      "UPDATE tasks SET due_date = '2025-01-03T08:30', status = 'doing' WHERE id = 8"
    ).run();
    await testDb.db.prepare(
      "INSERT INTO push_subscriptions (member_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)"
    ).bind(2, endpoint, serverPublicKey, randomBytes(16).toString("base64url")).run();
    const pushFetch = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", pushFetch);

    const env = makeEnv({
      VAPID_PUBLIC_KEY: serverPublicKey,
      VAPID_PRIVATE_KEY: privateJwk.d,
      VAPID_SUBJECT: "mailto:push@example.test",
    });
    await sendDeadlineReminders(env, new Date("2025-01-02T02:00:00.000Z"));
    await sendDeadlineReminders(env, new Date("2025-01-02T02:15:00.000Z"));

    expect(pushFetch).toHaveBeenCalledTimes(1);
    const delivery = await testDb.db.prepare(
      "SELECT sent_at FROM notification_deliveries WHERE task_id = 8 AND member_id = 2 AND kind = 'deadline_h1'"
    ).first<{ sent_at: string }>();
    expect(delivery?.sent_at).toBe("2025-01-02T02:00:00.000Z");
  });

  it("sends and deduplicates attendance reminders for subscribed PMs and members", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const publicJwk = publicKey.export({ format: "jwk" });
    const privateJwk = privateKey.export({ format: "jwk" });
    const publicBytes = Buffer.concat([
      Buffer.from([4]),
      Buffer.from(publicJwk.x!, "base64url"),
      Buffer.from(publicJwk.y!, "base64url"),
    ]);
    const serverPublicKey = publicBytes.toString("base64url");
    const addSubscription = (memberId: number) =>
      testDb.db.prepare(
        "INSERT INTO push_subscriptions (member_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)"
      ).bind(
        memberId,
        `https://fcm.googleapis.com/subscription/class-${memberId}`,
        serverPublicKey,
        randomBytes(16).toString("base64url")
      ).run();

    await testDb.db.prepare(
      `INSERT INTO class_schedules (
        workspace_id, matkul, weekday, start_time, start_date,
        end_date, occurrence_limit, created_by, created_at, updated_at
      ) VALUES (1, 'Basis Data', 5, '09:00', '2025-01-01', NULL, 2, 1, ?, ?)`
    ).bind("2025-01-01T00:00:00.000Z", "2025-01-01T00:00:00.000Z").run();
    await addSubscription(1);
    await addSubscription(2);
    const pushFetch = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", pushFetch);

    const env = makeEnv({
      VAPID_PUBLIC_KEY: serverPublicKey,
      VAPID_PRIVATE_KEY: privateJwk.d,
      VAPID_SUBJECT: "mailto:push@example.test",
    });
    const reminderTime = new Date("2025-01-03T02:30:00.000Z");
    await sendClassAttendanceReminders(env, reminderTime);
    await sendClassAttendanceReminders(env, reminderTime);

    expect(pushFetch).toHaveBeenCalledTimes(2);
    const deliveries = await testDb.db.prepare(
      "SELECT member_id FROM class_notification_deliveries WHERE schedule_id = 1 ORDER BY member_id"
    ).all<{ member_id: number }>();
    expect(deliveries.results.map((delivery) => delivery.member_id)).toEqual([1, 2]);
  });

  it("Member cannot edit another member's task, create tasks, delete tasks, or edit title/due_date", async () => {
    const mayaToken = await signAccessToken("maya@team.edu");

    // Task 3 belongs to Noah (id=3)
    const otherRes = await req("/api/tasks/3", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "done" }),
    });
    expect(otherRes.status).toBe(403);

    // Own task title edit refused
    const editTitleRes = await req("/api/tasks/1", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Hijacked title" }),
    });
    expect(editTitleRes.status).toBe(403);

    // Create task refused
    const postRes = await req("/api/tasks", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ project_id: 1, assignee_id: 2, title: "Nope" }),
    });
    expect(postRes.status).toBe(403);

    // Delete task refused
    const delRes = await req("/api/tasks/1", {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken },
    });
    expect(delRes.status).toBe(403);
    expect(await testDb.db.prepare(
      "SELECT id FROM tasks WHERE id = 1"
    ).first<{ id: number }>()).toEqual({ id: 1 });

    const pmToken = await signAccessToken("alex.pm@team.edu");
    const pmDeleteRes = await req("/api/tasks/1", {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    expect(pmDeleteRes.status).toBe(200);
  });

  it("rejects unsafe non-http(s) proof URLs", async () => {
    const mayaToken = await signAccessToken("maya@team.edu");
    const res = await req("/api/tasks/1", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ proof_url: "javascript:alert(1)" }),
    });
    expect(res.status).toBe(400);
  });
});

describe("R5 & R6: Progress calculation, overdue, stale & 'No tasks yet'", () => {
  it("computes member & project progress accurately including 'No tasks yet'", async () => {
    const mayaToken = await signAccessToken("maya@team.edu");
    const res = await req("/api/progress", {
      headers: { "Cf-Access-Jwt-Assertion": mayaToken },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      members: Array<{ name: string; total: number; done: number; percentage: number | null; label: string; overdue: number }>;
      projects: Array<{ name: string; total: number; label: string }>;
    };

    const liam = data.members.find((m) => m.name === "Liam Brooks");
    expect(liam).toBeDefined();
    expect(liam?.total).toBe(0);
    expect(liam?.percentage).toBeNull();
    expect(liam?.label).toBe("No tasks yet");

    const sofia = data.members.find((m) => m.name === "Sofia Alvarez");
    expect(sofia?.percentage).toBe(100);

    const emptyProject = data.projects.find((p) => p.name === "Design System Refresh");
    expect(emptyProject?.label).toBe("No tasks yet");

    // Seeded task 1 (Maya) due 2026-12-26 is overdue on 2026-12-31
    const maya = data.members.find((m) => m.name === "Maya Chen");
    expect(maya?.overdue).toBeGreaterThanOrEqual(1);
  });
});

describe("R7: Vault save, search, and delete permissions", () => {
  it("any team member can add a vault link and search across fields", async () => {
    const noahToken = await signAccessToken("noah@team.edu");
    const addRes = await req("/api/files", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": noahToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        project_id: 1,
        title: "Midterm Evaluation Slides",
        matkul: "Web Programming 2",
        type: "Slides",
        drive_url: "https://drive.google.com/file/d/midterm-slides/view",
      }),
    });
    expect(addRes.status).toBe(201);
    const created = (await addRes.json()) as {
      file: {
        id: number;
        matkul: string;
        uploaded_by: number;
        uploaded_by_name: string;
      };
    };
    expect(created.file.uploaded_by).toBe(3); // Noah
    expect(created.file.uploaded_by_name).toBe("Noah Patel");
    expect(created.file.matkul).toBe("Web Programming 2");

    const searchRes = await req("/api/files?q=Midterm%20Evaluation", {
      headers: { "Cf-Access-Jwt-Assertion": noahToken },
    });
    expect(searchRes.status).toBe(200);
    const searchData = (await searchRes.json()) as { files: Array<{ title: string }> };
    expect(searchData.files).toHaveLength(1);
    expect(searchData.files[0].title).toBe("Midterm Evaluation Slides");

    const matkulSearchRes = await req("/api/files?q=Web%20Programming%202", {
      headers: { "Cf-Access-Jwt-Assertion": noahToken },
    });
    const matkulSearchData = (await matkulSearchRes.json()) as {
      files: Array<{ matkul: string }>;
    };
    expect(matkulSearchData.files).toHaveLength(1);
    expect(matkulSearchData.files[0].matkul).toBe("Web Programming 2");

    // Search by semester works
    const semRes = await req("/api/files?q=Spring%202026", {
      headers: { "Cf-Access-Jwt-Assertion": noahToken },
    });
    const semData = (await semRes.json()) as { files: Array<{ project_semester: string }> };
    expect(semData.files.length).toBeGreaterThanOrEqual(3);

    const spacedAssignment = await req("/api/files", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": noahToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "PT 8",
        matkul: "Web Programming 2",
        drive_url: "https://drive.google.com/file/d/pt-eight/view",
      }),
    });
    expect(spacedAssignment.status).toBe(201);
    const compactSearch = await req("/api/files?q=PT8", {
      headers: { "Cf-Access-Jwt-Assertion": noahToken },
    });
    const compactSearchData = await compactSearch.json() as { files: Array<{ title: string }> };
    expect(compactSearchData.files[0]?.title).toBe("PT 8");

    // Member cannot delete file (403)
    const delMemberRes = await req(`/api/files/${created.file.id}`, {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": noahToken },
    });
    expect(delMemberRes.status).toBe(403);

    // PM can delete file (200)
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const delPmRes = await req(`/api/files/${created.file.id}`, {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    expect(delPmRes.status).toBe(200);
  });

  it("only lets a PM edit vault entries and their mata kuliah", async () => {
    const noahToken = await signAccessToken("noah@team.edu");
    const addRes = await req("/api/files", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": noahToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "PT 1",
        matkul: "Matkul lama",
        project_id: 1,
        drive_url: "https://drive.google.com/file/d/assignment/view",
      }),
    });
    const created = (await addRes.json()) as { file: { id: number } };

    const memberEdit = await req(`/api/files/${created.file.id}`, {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": noahToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ matkul: "Matkul baru" }),
    });
    expect(memberEdit.status).toBe(403);

    const pmToken = await signAccessToken("alex.pm@team.edu");
    const pmEdit = await req(`/api/files/${created.file.id}`, {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "PT 1 — revisi", matkul: "Matkul baru" }),
    });
    expect(pmEdit.status).toBe(200);
    const updated = (await pmEdit.json()) as {
      file: { title: string; matkul: string };
    };
    expect(updated.file.title).toBe("PT 1 — revisi");
    expect(updated.file.matkul).toBe("Matkul baru");
  });

  it("rejects vault entry with no links or invalid protocol", async () => {
    const mayaToken = await signAccessToken("maya@team.edu");
    const emptyRes = await req("/api/files", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "No links here" }),
    });
    expect(emptyRes.status).toBe(400);

    const badUrlRes = await req("/api/files", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Bad link",
        drive_url: "ftp://evil.example.com/file",
      }),
    });
    expect(badUrlRes.status).toBe(400);
  });
});

describe("Class schedule permissions and CRUD", () => {
  const schedulePayload = {
    matkul: "Basis Data",
    weekday: 1,
    start_time: "09:30",
    start_date: "2026-03-01",
    end_date: null,
    occurrence_limit: 16,
  };

  it("allows all members to read schedules but restricts create, edit, and delete to PMs", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const memberToken = await signAccessToken("maya@team.edu");
    const memberHeaders = { "Cf-Access-Jwt-Assertion": memberToken };
    const jsonHeaders = {
      "Cf-Access-Jwt-Assertion": pmToken,
      "Content-Type": "application/json",
    };

    expect((await req("/api/class-schedules", { headers: memberHeaders })).status).toBe(200);
    const memberCreate = await req("/api/class-schedules", {
      method: "POST",
      headers: { ...memberHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(schedulePayload),
    });
    expect(memberCreate.status).toBe(403);

    const createdResponse = await req("/api/class-schedules", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify(schedulePayload),
    });
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as {
      schedule: { id: number; matkul: string; occurrence_limit: number };
    };
    expect(created.schedule).toMatchObject({
      matkul: "Basis Data",
      occurrence_limit: 16,
    });

    const memberSchedules = await req("/api/class-schedules", { headers: memberHeaders });
    expect((await memberSchedules.json() as { schedules: unknown[] }).schedules).toHaveLength(1);

    const updatedPayload = {
      ...schedulePayload,
      matkul: "Basis Data II",
      start_time: "10:00",
      occurrence_limit: 20,
    };
    const memberUpdate = await req(`/api/class-schedules/${created.schedule.id}`, {
      method: "PATCH",
      headers: { ...memberHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(updatedPayload),
    });
    expect(memberUpdate.status).toBe(403);

    const updatedResponse = await req(`/api/class-schedules/${created.schedule.id}`, {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify(updatedPayload),
    });
    expect(updatedResponse.status).toBe(200);
    expect((await updatedResponse.json() as { schedule: { matkul: string; start_time: string } }).schedule)
      .toMatchObject({ matkul: "Basis Data II", start_time: "10:00" });

    const memberDelete = await req(`/api/class-schedules/${created.schedule.id}`, {
      method: "DELETE",
      headers: memberHeaders,
    });
    expect(memberDelete.status).toBe(403);

    const deleted = await req(`/api/class-schedules/${created.schedule.id}`, {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    expect(deleted.status).toBe(200);
  });

  it("rejects schedules without exactly one valid repeat limit", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const invalid = await req("/api/class-schedules", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...schedulePayload,
        end_date: "2026-03-30",
      }),
    });
    expect(invalid.status).toBe(400);
  });
});

describe("CRM fixes: auto-vault, notifications, hard deletes", () => {
  it("auto-adds completed task to Vault and removes all traces when Vault item is deleted", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");

    const createRes = await req("/api/tasks", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        project_id: 1,
        assignee_id: 2,
        title: "Auto Vault Deliverable",
        proof_url: "https://drive.google.com/file/d/auto-vault/view",
      }),
    });
    expect(createRes.status).toBe(201);
    const { task } = (await createRes.json()) as { task: { id: number } };

    const doneRes = await req(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "done" }),
    });
    expect(doneRes.status).toBe(200);

    const vaultRes = await req("/api/files?q=Auto%20Vault%20Deliverable", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    expect(vaultRes.status).toBe(200);
    const vaultData = (await vaultRes.json()) as {
      files: Array<{ id: number; title: string; drive_url: string | null }>;
    };
    expect(vaultData.files).toHaveLength(1);
    expect(vaultData.files[0].drive_url).toBe("https://drive.google.com/file/d/auto-vault/view");

    const delRes = await req(`/api/files/${vaultData.files[0].id}`, {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    expect(delRes.status).toBe(200);

    const vaultAfter = await req("/api/files?q=Auto%20Vault%20Deliverable", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    expect(((await vaultAfter.json()) as { files: unknown[] }).files).toHaveLength(0);

    const taskAfter = await req("/api/tasks", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    const tasksData = (await taskAfter.json()) as {
      tasks: Array<{ id: number; proof_url: string | null }>;
    };
    expect(tasksData.tasks.find((t) => t.id === task.id)?.proof_url).toBeNull();
  });

  it("notifies recipient on help request and deletes help request from DB on resolve", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const mayaToken = await signAccessToken("maya@team.edu");

    const helpRes = await req("/api/help-requests", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipient_id: 1,
        message: "Need help with API contract",
      }),
    });
    expect(helpRes.status).toBe(201);
    const { id: helpId } = (await helpRes.json()) as { id: number };

    const notifRes = await req("/api/notifications", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    expect(notifRes.status).toBe(200);
    const notifData = (await notifRes.json()) as {
      notifications: Array<{ id: number; kind: string; help_request_id: number | null; is_read: number }>;
      unreadCount: number;
    };
    expect(notifData.unreadCount).toBeGreaterThanOrEqual(1);
    expect(
      notifData.notifications.some((n) => n.kind === "help_request" && n.help_request_id === helpId)
    ).toBe(true);

    const resolveRes = await req(`/api/help-requests/${helpId}`, {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "resolved" }),
    });
    expect(resolveRes.status).toBe(200);

    const helpListAfter = await req("/api/help-requests", {
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    });
    const helpListData = (await helpListAfter.json()) as { requests: Array<{ id: number }> };
    expect(helpListData.requests.some((r) => r.id === helpId)).toBe(false);
  });

  it("pushes in-app events and permanently clears notification rows with a device clear push", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const mayaToken = await signAccessToken("maya@team.edu");
    const pm = await testDb.db.prepare(
      "SELECT id, workspace_id FROM members WHERE email = ?"
    ).bind("alex.pm@team.edu").first<{ id: number; workspace_id: number }>();
    const maya = await testDb.db.prepare(
      "SELECT id FROM members WHERE email = ?"
    ).bind("maya@team.edu").first<{ id: number }>();
    expect(pm).not.toBeNull();
    expect(maya).not.toBeNull();

    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const publicJwk = publicKey.export({ format: "jwk" });
    const privateJwk = privateKey.export({ format: "jwk" });
    const serverPublicKey = Buffer.concat([
      Buffer.from([4]),
      Buffer.from(publicJwk.x!, "base64url"),
      Buffer.from(publicJwk.y!, "base64url"),
    ]).toString("base64url");
    const pmEndpoint = "https://fcm.googleapis.com/subscription/clear-pm";
    const mayaEndpoint = "https://fcm.googleapis.com/subscription/clear-maya";
    for (const [memberId, endpoint] of [[pm!.id, pmEndpoint], [maya!.id, mayaEndpoint]] as const) {
      await testDb.db.prepare(
        "INSERT INTO push_subscriptions (member_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)"
      ).bind(memberId, endpoint, serverPublicKey, randomBytes(16).toString("base64url")).run();
    }

    const originalFetch = globalThis.fetch;
    const pushFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === `${TEAM_DOMAIN}/cdn-cgi/access/certs`) return originalFetch(input, init);
      return new Response(null, { status: 201 });
    });
    vi.stubGlobal("fetch", pushFetch);
    const env = {
      VAPID_PUBLIC_KEY: serverPublicKey,
      VAPID_PRIVATE_KEY: privateJwk.d!,
      VAPID_SUBJECT: "mailto:push@example.test",
    };

    const helpRes = await req("/api/help-requests", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ recipient_id: pm!.id, message: "Help me test push" }),
    }, env);
    expect(helpRes.status).toBe(201);
    const { id: helpId } = await helpRes.json() as { id: number };

    const replyRes = await req(`/api/help-requests/${helpId}/messages`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": pmToken, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Reply push is working" }),
    }, env);
    expect(replyRes.status).toBe(201);

    const reviewRes = await req("/api/tasks/8/review", {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "submit",
        proof_url: "https://github.com/team/capstone/pull/notifications-test",
      }),
    }, env);
    expect(reviewRes.status).toBe(200);

    const clearRes = await req("/api/notifications", {
      method: "DELETE",
      headers: { "Cf-Access-Jwt-Assertion": pmToken },
    }, env);
    expect(await clearRes.json()).toMatchObject({
      deleted: 2,
      push_cleared: true,
      push_errors: [],
    });

    const pmNotifications = await testDb.db.prepare(
      "SELECT COUNT(*) AS count FROM notifications WHERE recipient_id = ? AND workspace_id = ?"
    ).bind(pm!.id, pm!.workspace_id).first<{ count: number }>();
    const mayaNotifications = await testDb.db.prepare(
      "SELECT COUNT(*) AS count FROM notifications WHERE recipient_id = ?"
    ).bind(maya!.id).first<{ count: number }>();
    expect(pmNotifications?.count).toBe(0);
    expect(mayaNotifications?.count).toBe(1);
    const deliveredEndpoints = pushFetch.mock.calls
      .map(([input]) => typeof input === "string" ? input : input.toString())
      .filter((url) => url.includes("/subscription/"));
    expect(deliveredEndpoints).toEqual([pmEndpoint, mayaEndpoint, pmEndpoint, pmEndpoint]);
  });

  it("allows PM workspace test notifications and restricts all-user broadcast to system admin", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const mayaToken = await signAccessToken("maya@team.edu");

    const memberRes = await req("/api/notifications/test", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ scope: "self" }),
    });
    expect(memberRes.status).toBe(403);

    const pmAllRes = await req("/api/notifications/test", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ scope: "all" }),
    });
    expect(pmAllRes.status).toBe(403);

    const pmWorkspaceRes = await req("/api/notifications/test", {
      method: "POST",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        scope: "workspace",
        title: "PM Check",
        body: "Testing workspace alerts",
      }),
    });
    expect(pmWorkspaceRes.status).toBe(200);
    const pmPayload = (await pmWorkspaceRes.json()) as {
      total_recipients: number;
      in_app_sent: number;
    };
    expect(pmPayload.total_recipients).toBe(5);
    expect(pmPayload.in_app_sent).toBe(5);

    const adminSetupRes = await req("/api/setup", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        bootstrap_key: BOOTSTRAP_KEY,
        workspace_name: "Admin Group",
        name: "System Owner",
        username: "owner",
        email: "owner@team.edu",
        password: "OwnerPassword123!",
      }),
    });
    expect(adminSetupRes.status).toBe(201);
    const adminCookie = adminSetupRes.headers.get("Set-Cookie")?.split(";")[0] ?? "";

    const adminAllRes = await req("/api/notifications/test", {
      method: "POST",
      headers: {
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        scope: "all",
        title: "System Broadcast",
        body: "Testing all users",
      }),
    });
    expect(adminAllRes.status).toBe(200);
    const adminPayload = (await adminAllRes.json()) as {
      total_recipients: number;
      in_app_sent: number;
    };
    expect(adminPayload.total_recipients).toBeGreaterThanOrEqual(6);
    expect(adminPayload.in_app_sent).toBe(adminPayload.total_recipients);
  });

  it("reports missing subscriptions and push-service HTTP failures in test responses", async () => {
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const pm = await testDb.db.prepare(
      "SELECT id FROM members WHERE email = ?"
    ).bind("alex.pm@team.edu").first<{ id: number }>();
    expect(pm).not.toBeNull();

    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const publicJwk = publicKey.export({ format: "jwk" });
    const privateJwk = privateKey.export({ format: "jwk" });
    const serverPublicKey = Buffer.concat([
      Buffer.from([4]),
      Buffer.from(publicJwk.x!, "base64url"),
      Buffer.from(publicJwk.y!, "base64url"),
    ]).toString("base64url");
    const originalFetch = globalThis.fetch;
    const pushFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === `${TEAM_DOMAIN}/cdn-cgi/access/certs`) return originalFetch(input, init);
      return new Response("Push service unavailable", { status: 503 });
    });
    vi.stubGlobal("fetch", pushFetch);

    const env = {
      VAPID_PUBLIC_KEY: serverPublicKey,
      VAPID_PRIVATE_KEY: privateJwk.d!,
      VAPID_SUBJECT: "mailto:push@example.test",
    };
    const headers = {
      "Cf-Access-Jwt-Assertion": pmToken,
      "Content-Type": "application/json",
    };
    const noSubscriptionRes = await req("/api/notifications/test", {
      method: "POST",
      headers,
      body: JSON.stringify({ scope: "self" }),
    }, env);
    expect(await noSubscriptionRes.json()).toMatchObject({
      push_failed: 1,
      push_errors: ["No push subscription is registered for this user."],
    });

    await testDb.db.prepare(
      "INSERT INTO push_subscriptions (member_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)"
    ).bind(
      pm!.id,
      "https://fcm.googleapis.com/subscription/test",
      serverPublicKey,
      randomBytes(16).toString("base64url")
    ).run();
    const failedPushRes = await req("/api/notifications/test", {
      method: "POST",
      headers,
      body: JSON.stringify({ scope: "self" }),
    }, env);
    expect(await failedPushRes.json()).toMatchObject({
      total_recipients: 1,
      in_app_sent: 1,
      push_delivered: 0,
      push_failed: 1,
      push_errors: ["Push service returned HTTP 503."],
    });
    expect(pushFetch).toHaveBeenCalledTimes(2);
  });
});
