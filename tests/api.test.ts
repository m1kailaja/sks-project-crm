import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { app } from "../worker/index.ts";
import { clearJwksCache } from "../worker/auth.ts";
import type { Env } from "../worker/types.ts";
import { createTestD1 } from "./d1-mock.ts";

const TEAM_DOMAIN = "https://example-team.cloudflareaccess.com";
const AUD = "test-access-aud-tag";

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
  const setupPayload = (email: string, workspace_name: string) => ({
    workspace_name,
    name: "Workspace PM",
    email,
    password: "a-very-long-password-123",
  });

  async function createWorkspace(email: string, name: string) {
    const response = await req("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(setupPayload(email, name)),
    });
    const data = (await response.json()) as { workspace_id: number };
    const cookie = response.headers.get("Set-Cookie")?.split(";")[0];
    return { response, data, cookie };
  }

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

  it("throttles repeated bad password attempts", async () => {
    await createWorkspace("owner@first.test", "First Team");
    const login = () =>
      req("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "owner@first.test", password: "wrong-password" }),
      });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await login()).status).toBe(401);
    }
    expect((await login()).status).toBe(429);
  });

  it("creates the SKS username roster and lets invitees set their own passwords", async () => {
    const response = await req("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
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
    expect((await otherMembers.json() as { members: unknown[] }).members).toHaveLength(1);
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
    const otherOwnerId = (await otherMembers.json() as { members: Array<{ id: number }> }).members[0].id;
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
    const resolve = await req(`/api/help-requests/${id}`, {
      method: "PATCH",
      headers: { "Cf-Access-Jwt-Assertion": mayaToken, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "resolved" }),
    });
    expect(resolve.status).toBe(200);
    const finalView = await req("/api/help-requests", { headers: { "Cf-Access-Jwt-Assertion": mayaToken } });
    expect((await finalView.json() as { requests: Array<{ id: number; status: string; messages: unknown[] }> }).requests.find((thread) => thread.id === id)).toMatchObject({ status: "resolved", messages: [{}, {}] });
  });

  it("Member can move own task todo -> doing -> done with optional proof URL, cannot reopen Done", async () => {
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

    const doneRes = await req("/api/tasks/8", {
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
    expect(doneRes.status).toBe(200);
    const doneTask = (await doneRes.json()) as { task: { status: string; proof_url: string } };
    expect(doneTask.task.status).toBe("done");
    expect(doneTask.task.proof_url).toBe("https://github.com/team/capstone/pull/99");

    // Member CANNOT reopen Done task
    const reopenMemberRes = await req("/api/tasks/8", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": mayaToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "doing" }),
    });
    expect(reopenMemberRes.status).toBe(403);

    // PM CAN reopen Done task
    const pmToken = await signAccessToken("alex.pm@team.edu");
    const reopenPmRes = await req("/api/tasks/8", {
      method: "PATCH",
      headers: {
        "Cf-Access-Jwt-Assertion": pmToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "doing" }),
    });
    expect(reopenPmRes.status).toBe(200);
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
