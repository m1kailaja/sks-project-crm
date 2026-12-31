import { useCallback, useEffect, useState } from "react";
import {
  CheckSquare,
  FolderArchive,
  FolderKanban,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  RefreshCw,
  Shield,
  Users,
} from "lucide-react";
import { CelebrationOverlay } from "@/components/Celebration";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api, ApiError, setStoredDevEmail } from "@/lib/api";
import type {
  Member,
  ProgressResponse,
  ProjectSummary,
  TaskItem,
  TaskStatus,
} from "@/lib/types";
import { cn, getInitials } from "@/lib/utils";
import { MyTasksPage } from "@/pages/MyTasksPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { ProjectsPage } from "@/pages/ProjectsPage";
import { LandingPage, LoginPage, SetupPage } from "@/pages/PublicPages";
import { HelpPage } from "@/pages/HelpPage";
import { TeamPage } from "@/pages/TeamPage";
import { VaultPage } from "@/pages/VaultPage";

type TabKey = "overview" | "my-tasks" | "projects" | "team" | "vault" | "help";

const NAV_ITEMS: Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "my-tasks", label: "My Tasks", icon: CheckSquare },
  { key: "projects", label: "Projects", icon: FolderKanban },
  { key: "team", label: "Team", icon: Users },
  { key: "vault", label: "Vault", icon: FolderArchive },
  { key: "help", label: "Ask for help", icon: LifeBuoy },
];

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [publicPage, setPublicPage] = useState<"landing" | "login" | "setup">(
    () => window.location.pathname === "/login"
      ? "login"
      : window.location.pathname === "/setup" ? "setup" : "landing"
  );
  const [vaultProjectFilter, setVaultProjectFilter] = useState<string>("all");
  const [me, setMe] = useState<Member | null>(null);
  const [authMode, setAuthMode] = useState<"access" | "dev" | "password">("access");
  const [devMembers, setDevMembers] = useState<Member[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<{
    message: string;
    status: number;
    email?: string;
  } | null>(null);
  const [celebrationMsg, setCelebrationMsg] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setAuthError(null);
    try {
      const meRes = await api.getMe();
      setMe(meRes.member);
      setAuthMode(meRes.authMode);
      setWorkspaceName(meRes.workspace_name ?? "");
      setNeedsSetup(false);
      if (meRes.devMembers) {
        setDevMembers(meRes.devMembers);
      }

      const [membersRes, projectsRes, tasksRes, progressRes] = await Promise.all([
        api.getMembers(),
        api.getProjects(),
        api.getTasks(),
        api.getProgress(),
      ]);

      setMembers(membersRes.members);
      setProjects(projectsRes.projects);
      setTasks(tasksRes.tasks);
      setProgress(progressRes);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthError({
          message: err.message,
          status: err.status,
          email: err.email,
        });
        setMe(null);
        const setupRes = await api.getSetupStatus();
        setNeedsSetup(setupRes.needsSetup);
      } else {
        setAuthError({
          message: err instanceof Error ? err.message : "Failed to load dashboard.",
          status: 500,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    function syncPublicPage() {
      const path = window.location.pathname;
      setPublicPage(path === "/login" ? "login" : path === "/setup" ? "setup" : "landing");
    }
    window.addEventListener("popstate", syncPublicPage);
    return () => window.removeEventListener("popstate", syncPublicPage);
  }, []);

  useEffect(() => {
    if (me && window.location.pathname === "/login") {
      window.history.replaceState({}, "", "/");
    }
  }, [me]);

  function navigatePublicPage(page: "landing" | "login" | "setup") {
    const path = page === "login" ? "/login" : page === "setup" ? "/setup" : "/";
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
    setPublicPage(page);
  }

  async function handleUpdateTask(
    task: TaskItem,
    payload: { status?: TaskStatus; proof_url?: string | null }
  ) {
    const prevMyTotal = tasks.filter((t) => me && t.assignee_ids.includes(me.id)).length;
    const prevMyDone = tasks.filter(
      (t) => me && t.assignee_ids.includes(me.id) && t.status === "done"
    ).length;

    await api.updateTask(task.id, payload);
    const [projectsRes, tasksRes, progressRes] = await Promise.all([
      api.getProjects(),
      api.getTasks(),
      api.getProgress(),
    ]);
    setProjects(projectsRes.projects);
    setTasks(tasksRes.tasks);
    setProgress(progressRes);

    // Trigger small celebration if user just reached 100% on their tasks or on a project!
    if (payload.status === "done" && me) {
      const nextMyTasks = tasksRes.tasks.filter((t) => t.assignee_ids.includes(me.id));
      const nextMyDone = nextMyTasks.filter((t) => t.status === "done").length;
      const updatedProject = projectsRes.projects.find((p) => p.id === task.project_id);

      if (
        nextMyTasks.length > 0 &&
        nextMyDone === nextMyTasks.length &&
        prevMyDone < prevMyTotal
      ) {
        setCelebrationMsg("100% Complete — all of your tasks are Done!");
      } else if (updatedProject && updatedProject.total > 0 && updatedProject.done === updatedProject.total) {
        setCelebrationMsg(`100% Complete — "${updatedProject.name}" is wrapped up!`);
      }
    }
  }

  async function handleDeleteTask(id: number) {
    if (!window.confirm("Delete this task?")) return;
    await api.deleteTask(id);
    await loadWorkspace();
  }

  async function handleDeleteProject(id: number, name: string) {
    if (
      !window.confirm(
        `Delete project "${name}"? Its tasks will be removed, while Vault files will be preserved as General / Archived.`
      )
    ) {
      return;
    }
    await api.deleteProject(id);
    await loadWorkspace();
  }

  function handleSwitchDevMember(email: string) {
    setStoredDevEmail(email);
    setLoading(true);
    void loadWorkspace();
  }

  async function handlePublicAuth(action: () => Promise<unknown>) {
    await action();
    setActiveTab("overview");
    navigatePublicPage("landing");
    setLoading(true);
    await loadWorkspace();
  }

  async function handleLogout() {
    try {
      await api.logout();
      setStoredDevEmail(null);
      setMe(null);
      setProgress(null);
      setAuthError(null);
      setLogoutError(null);
      setActiveTab("overview");
      navigatePublicPage("login");
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : "Could not sign out.");
    }
  }

  function handleOpenVaultForProject(projectId: number) {
    setVaultProjectFilter(String(projectId));
    setActiveTab("vault");
  }

  if (loading && !me && !authError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
          <RefreshCw className="size-6 animate-spin text-primary" />
          <span>Loading SKS Project...</span>
        </div>
      </div>
    );
  }

  if (authError || !me || !progress) {
    if (needsSetup) {
      return (
        <SetupPage
          onBack={() => navigatePublicPage("landing")}
          onCreate={(payload) => api.setupWorkspace(payload)}
          onContinue={() => {
            setLoading(true);
            navigatePublicPage("landing");
            void loadWorkspace();
          }}
        />
      );
    }
    if (publicPage === "login") {
      return (
        <LoginPage
          externalError={authError?.status === 401 ? null : authError?.message}
          onBack={() => navigatePublicPage("landing")}
          onLogin={(payload) => handlePublicAuth(() => api.login(payload))}
          onRegister={(payload) => handlePublicAuth(() => api.registerInvite(payload))}
          onReset={(payload) => api.resetPassword(payload)}
        />
      );
    }
    if (publicPage === "setup") {
      return (
        <SetupPage
          onBack={() => navigatePublicPage("landing")}
          onCreate={(payload) => api.setupWorkspace(payload)}
          onContinue={() => {
            setLoading(true);
            navigatePublicPage("landing");
            void loadWorkspace();
          }}
        />
      );
    }
    return (
      <LandingPage
        onSignIn={() => navigatePublicPage("login")}
        onCreateWorkspace={() => navigatePublicPage("setup")}
      />
    );
  }

  const overdueCount = progress.summary.overdue_tasks;
  const activeLabel = NAV_ITEMS.find((item) => item.key === activeTab)?.label ?? "Overview";

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r bg-card lg:flex">
        <button
          type="button"
          className="flex items-center gap-3 border-b px-5 py-5 text-left"
          onClick={() => setActiveTab("overview")}
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <FolderKanban className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">SKS Project</span>
            <span className="block truncate text-xs text-muted-foreground">{workspaceName || "Team workspace"}</span>
          </span>
        </button>

        <div className="px-3 pt-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Workspace
          </p>
          <nav aria-label="Workspace navigation" className="space-y-1">
            {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveTab(key)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors",
                    active
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  <span className="flex-1">{label}</span>
                  {key === "team" && overdueCount > 0 && (
                    <Badge variant="destructive" className="h-5 min-w-5 justify-center px-1 text-[10px]">
                      {overdueCount}
                    </Badge>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {me.role === "pm" && activeTab !== "overview" && (
          <div className="mx-4 mt-6 rounded-xl border bg-muted/40 p-3">
            <p className="mb-2 text-xs font-semibold">Quick action</p>
            <CreateTaskDialog
              projects={projects}
              members={members}
              triggerLabel="Add a task"
              onCreated={loadWorkspace}
            />
            <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
              Assign it to one or more teammates.
            </p>
          </div>
        )}

        <div className="mt-auto space-y-3 border-t p-4">
          {authMode === "dev" && devMembers.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
              <span className="text-[11px] font-medium text-amber-800">Development identity</span>
              <Select value={me.email} onValueChange={handleSwitchDevMember}>
                <SelectTrigger className="h-8 border-amber-200 bg-white text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {devMembers.map((dm) => (
                    <SelectItem key={dm.id} value={dm.email}>
                      {dm.name} ({dm.role.toUpperCase()})
                    </SelectItem>
                  ))}
                  <SelectItem value="outsider@external.com">Outsider (Refused)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-center gap-3">
            <Avatar className="size-9">
              <AvatarFallback className="text-xs">{getInitials(me.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{me.name}</p>
              <p className="truncate text-xs text-muted-foreground">@{me.username || me.email}</p>
            </div>
            <Badge variant={me.role === "pm" ? "default" : "secondary"}>
              {me.role === "pm" && <Shield className="size-3" />}
              {me.role === "pm" ? "PM" : "Member"}
            </Badge>
          </div>
          {authMode === "password" && (
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start text-muted-foreground"
              onClick={() => void handleLogout()}
            >
              <LogOut className="size-4" />
              Sign out
            </Button>
          )}
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b bg-card/95 px-4 py-3 backdrop-blur-sm lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="flex min-w-0 items-center gap-2.5 text-left"
              onClick={() => setActiveTab("overview")}
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <FolderKanban className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">SKS Project</span>
                <span className="block truncate text-[11px] text-muted-foreground">{workspaceName || "Team workspace"}</span>
              </span>
            </button>
            <div className="flex shrink-0 items-center gap-2">
              <Avatar className="size-8">
                <AvatarFallback className="text-[11px]">{getInitials(me.name)}</AvatarFallback>
              </Avatar>
              <Badge variant={me.role === "pm" ? "default" : "secondary"}>
                {me.role === "pm" ? "PM" : "Member"}
              </Badge>
              {authMode === "password" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Sign out"
                  onClick={() => void handleLogout()}
                >
                  <LogOut className="size-4" />
                </Button>
              )}
            </div>
          </div>
          <nav aria-label="Primary" className="mt-3 flex gap-1 overflow-x-auto">
            {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                aria-current={activeTab === key ? "page" : undefined}
                onClick={() => setActiveTab(key)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium",
                  activeTab === key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"
                )}
              >
                <Icon className="size-3.5" />
                {label}
                {key === "team" && overdueCount > 0 && (
                  <span className="rounded-full bg-rose-100 px-1.5 text-[10px] text-rose-700">{overdueCount}</span>
                )}
              </button>
            ))}
          </nav>
          {me.role === "pm" && (
            <div className="mt-2">
              <CreateTaskDialog
                projects={projects}
                members={members}
                triggerVariant="secondary"
                triggerLabel="Add a task"
                onCreated={loadWorkspace}
              />
            </div>
          )}
        </header>

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mb-5 hidden items-center justify-between lg:flex">
          <p className="text-xs font-medium text-muted-foreground">
            {workspaceName || "SKS Project"} <span className="mx-1.5">/</span> {activeLabel}
          </p>
          <p className="text-xs text-muted-foreground">
            Signed in as <span className="font-medium text-foreground">{me.name}</span>
          </p>
        </div>
        {logoutError && (
          <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
            {logoutError}
          </p>
        )}
        {activeTab === "overview" && (
          <OverviewPage
            me={me}
            progress={progress}
            projects={projects}
            members={members}
            tasks={tasks}
            onNavigate={setActiveTab}
            onRefresh={loadWorkspace}
            onDeleteTask={handleDeleteTask}
          />
        )}

        {activeTab === "my-tasks" && (
          <MyTasksPage
            me={me}
            tasks={tasks}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
          />
        )}

        {activeTab === "projects" && (
          <ProjectsPage
            me={me}
            projects={projects}
            members={members}
            onRefresh={loadWorkspace}
            onDeleteProject={handleDeleteProject}
            onOpenVaultForProject={handleOpenVaultForProject}
          />
        )}

        {activeTab === "team" && (
          <TeamPage
            me={me}
            membersProgress={progress.members}
            projects={projects}
            members={members}
            onRefresh={loadWorkspace}
          />
        )}

        {activeTab === "vault" && (
          <VaultPage
            me={me}
            projects={projects}
            initialProjectFilter={vaultProjectFilter}
            onClearInitialFilter={() => setVaultProjectFilter("all")}
          />
        )}

        {activeTab === "help" && (
          <HelpPage me={me} members={members} tasks={tasks} />
        )}
      </main>
      </div>

      <CelebrationOverlay
        message={celebrationMsg}
        onDone={() => setCelebrationMsg(null)}
      />
    </div>
  );
}

export default App;
