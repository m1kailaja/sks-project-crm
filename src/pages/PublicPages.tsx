import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  BarChart3,
  BriefcaseBusiness,
  Check,
  Copy,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  FolderKanban,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n";

function PublicLanguageToggle() {
  const { language, setLanguage, t } = useLanguage();
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1" aria-label={t("Language")}>
      {(["id", "en"] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={language === value}
          onClick={() => setLanguage(value)}
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            language === value ? "bg-emerald-100 text-emerald-800" : "text-slate-500"
          }`}
        >
          {value.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm shadow-emerald-200">
        <FolderKanban className="size-[18px]" />
      </span>
      <span className={`text-[15px] font-semibold tracking-tight ${inverse ? "text-white" : "text-slate-950"}`}>
        SKS Project
      </span>
    </span>
  );
}

function getUrlCode(name: string): string {
  const hash = window.location.hash.startsWith("#")
    ? new URLSearchParams(window.location.hash.slice(1)).get(name)
    : null;
  return hash ?? new URLSearchParams(window.location.search).get(name) ?? "";
}

function DashboardPreview() {
  const { t } = useLanguage();
  return (
    <div className="relative mx-auto w-full max-w-[560px]">
      <div className="absolute -left-8 top-12 size-32 rounded-full bg-emerald-200/60 blur-3xl" />
      <div className="absolute -right-4 bottom-8 size-36 rounded-full bg-orange-200/70 blur-3xl" />
      <div className="relative rotate-[1deg] rounded-[26px] border border-white/80 bg-white p-3 shadow-[0_30px_90px_-35px_rgba(54,41,97,0.35)] sm:p-4">
        <div className="flex items-center justify-between border-b border-slate-100 px-1 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <BarChart3 className="size-4" />
            </span>
            <div>
              <div className="text-[11px] font-semibold text-slate-800">{t("Sample workspace")}</div>
              <div className="text-[9px] text-slate-400">{t("Projects, tasks, and team progress")}</div>
            </div>
          </div>
          <div className="flex -space-x-1.5">
            {["bg-orange-300", "bg-sky-300", "bg-emerald-300", "bg-emerald-300"].map((tone) => (
              <span key={tone} className={`size-6 rounded-full border-2 border-white ${tone}`} />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 py-3">
          {[
            { label: "Active projects", value: "04", change: "In this workspace", tone: "text-emerald-700" },
            { label: "Tasks completed", value: "60%", change: "6 of 10 tasks done", tone: "text-emerald-700" },
            { label: "Team members", value: "05", change: "One shared workspace", tone: "text-orange-700" },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-slate-50 p-2.5 sm:p-3">
              <div className="text-[9px] text-slate-500 sm:text-[10px]">{t(item.label)}</div>
              <div className="mt-1 text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">{item.value}</div>
              <div className={`mt-0.5 text-[8px] font-medium sm:text-[9px] ${item.tone}`}>{t(item.change)}</div>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-100 p-3">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="text-[10px] font-semibold text-slate-800">{t("Projects in motion")}</div>
            <span className="text-[9px] font-medium text-emerald-700">{t("View all")} <ChevronRight className="inline size-3" /></span>
          </div>
          {[
            { name: "Capstone Web App", team: "3 tasks left", percentage: 40, color: "bg-emerald-500", avatar: "bg-emerald-100 text-emerald-700", initials: "CW" },
            { name: "User Research Sprint", team: "1 task left", percentage: 67, color: "bg-orange-400", avatar: "bg-orange-100 text-orange-700", initials: "UR" },
            { name: "Design System Refresh", team: "Not started", percentage: 0, color: "bg-emerald-500", avatar: "bg-emerald-100 text-emerald-700", initials: "DS" },
          ].map((project) => (
            <div key={project.name} className="flex items-center gap-2.5 border-t border-slate-50 py-2.5 first:border-0">
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg text-[9px] font-semibold ${project.avatar}`}>{project.initials}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[10px] font-medium text-slate-800">{project.name}</span>
                  <span className="text-[9px] font-semibold text-slate-600">{project.percentage}%</span>
                </div>
                <div className="mt-0.5 text-[9px] text-slate-400">{t(project.team)}</div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${project.color}`} style={{ width: `${project.percentage}%` }} />
                </div>
              </div>
              <CheckCircle2 className={`size-4 shrink-0 ${project.percentage === 100 ? "text-emerald-500" : "text-slate-200"}`} />
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5">
          <Sparkles className="size-3.5 text-emerald-600" />
          <span className="text-[9px] text-emerald-900"><strong>{t("Stay in sync.")}</strong> {t("Spot progress and blockers in one shared view.")}</span>
        </div>
      </div>
      <div className="absolute -bottom-5 -left-5 hidden items-center gap-2 rounded-2xl border border-white bg-white px-3 py-2.5 shadow-lg shadow-slate-200/70 sm:flex">
        <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700"><Check className="size-4" /></span>
        <span><span className="block text-[10px] font-semibold text-slate-800">{t("Everything in sync")}</span><span className="block text-[9px] text-slate-400">{t("Your team is making progress")}</span></span>
      </div>
    </div>
  );
}

export function LandingPage({
  onSignIn,
  onCreateWorkspace,
}: {
  onSignIn: () => void;
  onCreateWorkspace: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen overflow-hidden bg-[#faf9f7] text-slate-900">
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Brand />
        <nav className="flex items-center gap-3">
          <a href="#features" className="hidden text-sm font-medium text-slate-600 transition hover:text-slate-950 sm:block">{t("What you get")}</a>
          <button type="button" onClick={onCreateWorkspace} className="hidden text-sm font-medium text-slate-600 transition hover:text-emerald-700 sm:block">{t("Create workspace")}</button>
          <button type="button" onClick={onSignIn} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-emerald-200 hover:text-emerald-700">
            {t("Sign in")}
          </button>
          <PublicLanguageToggle />
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[0.94fr_1.06fr] lg:gap-10 lg:px-12 lg:pb-28 lg:pt-16">
          <div className="max-w-xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-white px-3 py-1.5 text-[11px] font-medium text-emerald-800 shadow-sm">
              <Sparkles className="size-3.5" /> {t("A calmer way to move work forward")}
            </div>
            <h1 className="text-[clamp(2.8rem,6vw,5.25rem)] font-semibold leading-[0.98] tracking-[-0.065em] text-slate-950">
              {t("Great work happens")} <span className="text-emerald-600">{t("in sync.")}</span>
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
              {t("Bring projects, tasks, team progress, and the files behind it all into one thoughtful workspace.")}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button type="button" onClick={onSignIn} className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-200 transition hover:-translate-y-0.5 hover:bg-emerald-700">
                {t("Open your workspace")} <ArrowRight className="size-4" />
              </button>
              <button type="button" onClick={onCreateWorkspace} className="inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold text-slate-600 transition hover:bg-white hover:text-slate-900">
                {t("Create a workspace")} <ChevronRight className="size-4" />
              </button>
              <a href="#features" className="inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold text-slate-600 transition hover:bg-white hover:text-slate-900">
                {t("Explore the workspace")} <ChevronRight className="size-4" />
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-emerald-600" /> {t("Team-only access")}</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-3.5 text-emerald-600" /> {t("Projects stay organized")}</span>
            </div>
          </div>
          <DashboardPreview />
        </section>

        <section id="features" className="border-y border-slate-200/70 bg-white/70">
          <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 lg:px-12 lg:py-16">
            <div className="mb-8 max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">{t("Your work, connected")}</p>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">{t("Less chasing. More making progress.")}</h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { icon: BriefcaseBusiness, title: t("Projects with momentum"), text: t("See milestones, deadlines, and progress together so the next step stays clear."), tone: "bg-emerald-100 text-emerald-700" },
                { icon: UsersRound, title: t("A team on the same page"), text: t("Know what is moving, what needs a hand, and how everyone's work adds up."), tone: "bg-orange-100 text-orange-700" },
                { icon: LockKeyhole, title: t("One home for the details"), text: t("Keep useful project links and shared files close to the work they support."), tone: "bg-emerald-100 text-emerald-700" },
              ].map(({ icon: Icon, title, text, tone }) => (
                <article key={title} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm shadow-slate-100/70">
                  <span className={`flex size-10 items-center justify-center rounded-xl ${tone}`}><Icon className="size-5" /></span>
                  <h3 className="mt-4 text-sm font-semibold text-slate-900">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
        <Brand />
        <span>{t("Made for teams that do great work together.")}</span>
      </footer>
    </div>
  );
}

export function LoginPage({
  externalError,
  onBack,
  onLogin,
  onRegister,
  onReset,
}: {
  externalError?: string | null;
  onBack: () => void;
  onLogin: (payload: { username: string; password: string }) => Promise<void>;
  onRegister: (payload: { invite_code: string; password: string }) => Promise<void>;
  onReset: (payload: { reset_code: string; password: string }) => Promise<unknown>;
}) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<"login" | "invite" | "reset">(
    () => getUrlCode("invite")
      ? "invite"
      : getUrlCode("reset") ? "reset" : "login"
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState(
    () => getUrlCode("invite")
  );
  const [resetCode, setResetCode] = useState(
    () => getUrlCode("reset")
  );
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await onLogin({ username, password });
      } else if (mode === "invite") {
        await onRegister({ invite_code: inviteCode, password });
      } else {
        await onReset({ reset_code: resetCode, password });
        window.history.replaceState({}, "", "/login");
        setMode("login");
        setPassword("");
        setResetCode("");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not complete sign in."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf9f7] px-5 py-10 text-slate-900">
      <div className="w-full max-w-[440px]">
        <div className="mb-8 flex items-center justify-between gap-3">
          <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-emerald-700">
            <ChevronRight className="size-4 rotate-180" /> {t("Back to SKS Project")}
          </button>
          <PublicLanguageToggle />
        </div>
        <section className="rounded-[28px] border border-slate-200/80 bg-white p-7 shadow-[0_24px_70px_-38px_rgba(54,41,97,0.3)] sm:p-9">
          <Brand />
          <div className="mt-9">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              {mode === "invite" ? <UsersRound className="size-5" /> : <LockKeyhole className="size-5" />}
            </div>
            <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950">
              {mode === "invite" ? t("Join your team") : mode === "reset" ? t("Choose a new password") : t("Welcome back")}
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {mode === "invite"
                ? t("Use the invite code your workspace admin shared and choose a password.")
                : mode === "reset"
                  ? t("Use the one-time reset code shared by your workspace PM.")
                  : t("Sign in with your username and password to continue to your team workspace.")}
            </p>
          </div>

          {(error || externalError) && (
            <div role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-5 text-amber-900">
              <p>{error || externalError}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "login" ? (
              <label className="block space-y-1.5 text-xs font-medium text-slate-700">
                {t("Username")}
                <input type="text" autoComplete="username" required value={username} onChange={(event) => setUsername(event.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm font-normal outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100" placeholder={t("e.g. miki")} />
              </label>
            ) : mode === "invite" ? (
              <label className="block space-y-1.5 text-xs font-medium text-slate-700">
                {t("Invite code")}
                <input type="text" autoComplete="off" required value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 font-mono text-sm font-normal outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100" placeholder={t("Paste your invite code")} />
              </label>
            ) : (
              <label className="block space-y-1.5 text-xs font-medium text-slate-700">
                {t("Reset code")}
                <input type="text" autoComplete="off" required value={resetCode} onChange={(event) => setResetCode(event.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 font-mono text-sm font-normal outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100" placeholder={t("Paste your one-time reset code")} />
              </label>
            )}
            <label className="block space-y-1.5 text-xs font-medium text-slate-700">
              {mode === "login" ? t("Password") : t("New password")}
              <span className="relative block">
                <input type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "login" ? 1 : 12} maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 pr-20 text-sm font-normal outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100" placeholder={mode === "login" ? t("Your password") : t("At least 12 characters")} />
                <button
                  type="button"
                  aria-label={t(showPassword ? "Hide password" : "Show password")}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute inset-y-0 right-0 inline-flex items-center gap-1.5 rounded-r-xl px-3 text-xs font-semibold text-slate-500 transition hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  {t(showPassword ? "Hide" : "Show")}
                </button>
              </span>
              {mode !== "login" && <span className="block font-normal text-slate-400">{t("Use at least 12 characters.")}</span>}
            </label>
            <button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-200/70 transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">
              {submitting ? t("Please wait...") : mode === "invite" ? t("Join workspace") : mode === "reset" ? t("Set new password") : t("Sign in")}
              {!submitting && <ArrowRight className="size-4" />}
            </button>
          </form>

          <button type="button" onClick={() => { setError(null); setMode(mode === "login" ? "invite" : "login"); }} className="mt-3 w-full rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50">
            {mode === "login" ? t("Have an invite code? Join your team") : t("Back to sign in")}
          </button>
          {mode === "login" && (
            <button type="button" onClick={() => { setError(null); setMode("reset"); }} className="mt-3 w-full text-xs font-medium text-slate-500 hover:text-emerald-700">
              {t("Have a password reset code?")}
            </button>
          )}

          <div className="mt-6 flex items-start gap-2 border-t border-slate-100 pt-5 text-[11px] leading-5 text-slate-400">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
            <span>{t("Your password is protected using a one-way password hash. SKS Project never stores it in readable form.")}</span>
          </div>
        </section>
        <p className="mt-5 text-center text-xs text-slate-400">{t("Need an invite? Contact your workspace administrator.")}</p>
      </div>
    </main>
  );
}

export function SetupPage({
  onBack,
  onCreate,
  onContinue,
}: {
  onBack: () => void;
  onCreate: (payload: {
    workspace_name: string;
    name: string;
    username: string;
    password: string;
    initial_members: Array<{ name: string; username: string }>;
  }) => Promise<{
    invites: Array<{ name: string; username: string; invite_code: string; expires_at: string }>;
  }>;
  onContinue: () => void;
}) {
  const { t } = useLanguage();
  const [workspaceName, setWorkspaceName] = useState("SKS Project");
  const [name, setName] = useState("Miki");
  const [username, setUsername] = useState("miki");
  const [password, setPassword] = useState("");
  const [initialMembers, setInitialMembers] = useState([
    { name: "Rio", username: "rio" },
    { name: "Rully", username: "rully" },
    { name: "Farrel", username: "farrel" },
    { name: "Futtuh", username: "futtuh" },
  ]);
  const [inviteLinks, setInviteLinks] = useState<Array<{ name: string; username: string; url: string }> | null>(null);
  const [copiedUsername, setCopiedUsername] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await onCreate({
        workspace_name: workspaceName,
        name,
        username,
        password,
        initial_members: initialMembers,
      });
      setInviteLinks(result.invites.map((invite) => ({
        name: invite.name,
        username: invite.username,
        url: `${window.location.origin}/login#invite=${encodeURIComponent(invite.invite_code)}`,
      })));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not create workspace."));
    } finally {
      setSubmitting(false);
    }
  }

  async function copyInvite(usernameToCopy: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUsername(usernameToCopy);
    } catch {
      setError(t("Could not copy automatically. Select and copy the invite link."));
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf9f7] px-5 py-10 text-slate-900">
      <section className="w-full max-w-[480px] rounded-[28px] border border-slate-200/80 bg-white p-7 shadow-[0_24px_70px_-38px_rgba(54,41,97,0.3)] sm:p-9">
        <div className="flex items-center justify-between gap-3">
          <Brand />
          <PublicLanguageToggle />
        </div>
        <div className="mt-8">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><BriefcaseBusiness className="size-5" /></div>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950">{t("Set up your workspace")}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">{t("Create the SKS Project workspace and your PM account. Rio, Rully, Farrel, and Futtuh will be invited as members and can choose their own passwords.")}</p>
        </div>
        {inviteLinks ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm leading-6 text-slate-600">
              {t("Workspace created. Share each private invite link with its teammate; they will choose their own password. Links expire in 7 days and work once.")}
            </p>
            {inviteLinks.map((invite) => (
              <div key={invite.username} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2 text-sm font-medium">
                  <span>{invite.name} <span className="text-slate-500">@{invite.username}</span></span>
                  <button
                    type="button"
                    onClick={() => void copyInvite(invite.username, invite.url)}
                    className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:text-emerald-900"
                  >
                    {copiedUsername === invite.username ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copiedUsername === invite.username ? t("Copied") : t("Copy")}
                  </button>
                </div>
                <input
                  aria-label={t("{name} invite link", { name: invite.name })}
                  readOnly
                  value={invite.url}
                  onFocus={(event) => event.currentTarget.select()}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                />
              </div>
            ))}
            {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
            <button type="button" onClick={onContinue} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-200/70 transition hover:bg-emerald-700">
              {t("Open SKS Project")} <ArrowRight className="size-4" />
            </button>
          </div>
        ) : (
          <>
        {error && <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-5 text-amber-900">{error}</p>}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {[
            { label: "Workspace name", value: workspaceName, set: setWorkspaceName, type: "text", placeholder: "e.g. Northstar Studio", autocomplete: "organization" },
            { label: "Your name", value: name, set: setName, type: "text", placeholder: "e.g. Jamie Lee", autocomplete: "name" },
            { label: "Username", value: username, set: setUsername, type: "text", placeholder: "miki", autocomplete: "username" },
            { label: "Password", value: password, set: setPassword, type: "password", placeholder: "At least 12 characters", autocomplete: "new-password" },
          ].map((field) => (
            <label key={field.label} className="block space-y-1.5 text-xs font-medium text-slate-700">
              {t(field.label)}
              <input type={field.type} autoComplete={field.autocomplete} required minLength={field.type === "password" ? 12 : field.label === "Username" ? 3 : undefined} maxLength={field.type === "password" ? 256 : field.label === "Username" ? 32 : 120} value={field.value} onChange={(event) => field.set(event.target.value)} placeholder={t(field.placeholder)} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm font-normal outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100" />
            </label>
          ))}
          <div className="space-y-3 rounded-xl border border-slate-200 p-3">
            <div>
              <p className="text-xs font-semibold text-slate-800">{t("Initial team members")}</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-500">{t("Each will join as a member and set a private password from their invite.")}</p>
            </div>
            {initialMembers.map((person, index) => (
              <div key={index} className="grid grid-cols-2 gap-2">
                <input
                  aria-label={t("{username} display name", { username: person.username })}
                  required
                  value={person.name}
                  onChange={(event) => setInitialMembers((current) => current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, name: event.target.value } : item
                  ))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  aria-label={t("{name} username", { name: person.name })}
                  required
                  minLength={3}
                  maxLength={32}
                  value={person.username}
                  onChange={(event) => setInitialMembers((current) => current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, username: event.target.value } : item
                  ))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>
          <button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-200/70 transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">
            {submitting ? t("Creating workspace...") : t("Create workspace")} {!submitting && <ArrowRight className="size-4" />}
          </button>
        </form>
        <button type="button" onClick={onBack} className="mt-3 w-full text-sm font-medium text-slate-500 hover:text-emerald-700">{t("Back to home")}</button>
        <p className="mt-5 border-t border-slate-100 pt-4 text-[11px] leading-5 text-slate-400">{t("Passwords are stored as salted, one-way hashes. Invite links expire after 7 days and can be used once.")}</p>
          </>
        )}
      </section>
    </main>
  );
}
