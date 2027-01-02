import { useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Check, LogOut, Moon, Palette, Shield, Sun, UserRound, type LucideIcon } from "lucide-react";
import {
  ACCENTS,
  E_IN,
  E_OUT,
  FernlyAvatar,
  FernlyCard,
  ViewHead,
  tintForId,
} from "@/components/fernly/primitives";
import { useLanguage, type Language } from "@/lib/i18n";
import type { Member } from "@/lib/types";
import { api } from "@/lib/api";
import { NotificationSettings } from "@/components/NotificationSettings";
import { ResetMemberPasswordDialog } from "@/components/ResetMemberPasswordDialog";

type Theme = "light" | "dark";
type SetTab = "look" | "notifications" | "profile";

const SET_TABS: { id: SetTab; label: string; icon: LucideIcon }[] = [
  { id: "look", label: "Appearance", icon: Palette },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "profile", label: "Account", icon: UserRound },
];

function Radios<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ id: T; label: string; hex?: string; icon?: LucideIcon }>;
  value: string;
  onChange: (v: T) => void;
}) {
  const gid = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.id.toLowerCase() === value.toLowerCase());

  const onKey = (e: ReactKeyboardEvent<HTMLButtonElement>, i: number) => {
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
    };
    const n = steps[e.key];
    const j =
      n !== undefined
        ? (i + n + options.length) % options.length
        : e.key === "Home"
          ? 0
          : e.key === "End"
            ? options.length - 1
            : -1;
    if (j < 0) return;
    e.preventDefault();
    onChange(options[j].id);
    refs.current[j]?.focus();
  };

  return (
    <div>
      <p id={gid} className="text-[13.5px] font-semibold text-muted-foreground">
        {label}
      </p>
      <div role="radiogroup" aria-labelledby={gid} className="mt-3 flex flex-wrap gap-2.5">
        {options.map((o, i) => {
          const on = i === idx;
          const Icon = o.icon;
          return (
            <button
              key={o.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (idx < 0 && i === 0) ? 0 : -1}
              onClick={() => onChange(o.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={`fy-focus inline-flex h-11 cursor-pointer items-center gap-2.5 rounded-full ${
                o.hex || o.icon ? "pl-2 pr-4" : "px-5"
              } text-[14.5px] font-medium transition-[background-color,box-shadow,color] duration-300 ${
                on
                  ? "bg-[var(--fy-soft)] text-foreground shadow-[inset_0_0_0_2px_var(--fy-600)]"
                  : "bg-muted text-muted-foreground shadow-[inset_0_0_0_1.5px_var(--border)] hover:text-foreground"
              }`}
            >
              {o.hex ? (
                <span
                  className="relative grid h-7 w-7 flex-none place-items-center rounded-full text-white"
                  style={{ background: o.hex }}
                >
                  <AnimatePresence initial={false}>
                    {on ? (
                      <motion.span
                        key="c"
                        initial={{ opacity: 0, scale: 0.7 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.7 }}
                        transition={{ duration: 0.25, ease: E_OUT }}
                        className="grid"
                      >
                        <Check className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
                      </motion.span>
                    ) : null}
                  </AnimatePresence>
                </span>
              ) : Icon ? (
                <span
                  className={`grid h-7 w-7 flex-none place-items-center rounded-full transition-colors duration-300 ${
                    on ? "fy-primary" : "bg-card"
                  }`}
                >
                  <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </span>
              ) : null}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SettingsPage({
  me,
  workspaceName,
  authMode,
  theme,
  onTheme,
  accent,
  onAccent,
  onLogout,
}: {
  me: Member;
  workspaceName: string;
  authMode: "access" | "dev" | "password";
  theme: Theme;
  onTheme: (t: Theme) => void;
  accent: string;
  onAccent: (hex: string) => void;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<SetTab>("look");
  const uid = useId();
  const { language, setLanguage, t } = useLanguage();
  const [languageError, setLanguageError] = useState<string | null>(null);

  async function changeLanguage(next: Language) {
    const previous = language;
    setLanguageError(null);
    setLanguage(next);
    try {
      await api.updateLanguagePreference(next);
    } catch (reason) {
      setLanguage(previous);
      setLanguageError(reason instanceof Error ? reason.message : t("Could not save your language preference."));
    }
  }

  return (
    <>
      <ViewHead
        title={t("Settings")}
        sub={t("Your workspace account, theme, and display preferences.")}
        id="fy-h-settings"
      />

      <div className="fy-set">
        <FernlyCard className="!p-2 sm:!p-2.5 md:self-start" label={t("Settings sections")}>
          <div role="tablist" aria-label={t("Settings sections")} className="grid grid-cols-3 gap-1 md:flex md:flex-col">
            {SET_TABS.map((tabItem) => {
              const on = tabItem.id === tab;
              const Icon = tabItem.icon;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  id={`${uid}-tab-${tabItem.id}`}
                  aria-controls={`${uid}-pane-${tabItem.id}`}
                  onClick={() => setTab(tabItem.id)}
                  className={`fy-focus-in relative flex h-11 min-w-0 cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-full px-3 text-[14px] font-medium transition-colors duration-300 md:justify-start md:px-4 ${
                    on ? "text-[#f2f8f4]" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {on ? (
                    <motion.span
                      layoutId="fy-set-pill"
                      className="fy-primary absolute inset-0 rounded-full"
                      transition={{ type: "spring", bounce: 0, duration: 0.4 }}
                    />
                  ) : null}
                  <Icon className="relative h-[18px] w-[18px] flex-none" strokeWidth={1.9} />
                  <span className="relative truncate">{t(tabItem.label)}</span>
                </button>
              );
            })}
          </div>
        </FernlyCard>

        <FernlyCard className="min-h-[320px]" label={t("Settings")}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              id={`${uid}-pane-${tab}`}
              role="tabpanel"
              aria-labelledby={`${uid}-tab-${tab}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: E_OUT } }}
              exit={{ opacity: 0, y: -6, transition: { duration: 0.16, ease: E_IN } }}
            >
              {tab === "look" ? (
                <div className="grid gap-7">
                  <div>
                    <h2 className="text-[20px] font-semibold tracking-[-0.02em]">
                      {t("Appearance")}
                    </h2>
                    <p className="mt-0.5 text-[14px] text-muted-foreground">
                      {t("The theme and accent re-tint the whole SKS Project workspace and are saved in your browser.")}
                    </p>
                  </div>
                  <Radios<Theme>
                    label={t("Theme")}
                    value={theme}
                    onChange={onTheme}
                    options={[
                      { id: "light", label: t("Light"), icon: Sun },
                      { id: "dark", label: t("Dark"), icon: Moon },
                    ]}
                  />
                  <Radios<string>
                    label={t("Accent")}
                    value={accent}
                    onChange={onAccent}
                    options={ACCENTS}
                  />
                  <Radios<Language>
                    label={t("Language")}
                    value={language}
                    onChange={(next) => void changeLanguage(next)}
                    options={[
                      { id: "id", label: "Bahasa Indonesia" },
                      { id: "en", label: "English" },
                    ]}
                  />
                  {languageError ? <p role="alert" className="text-sm text-[var(--fy-rose)]">{languageError}</p> : null}
                </div>
              ) : tab === "notifications" ? (
                <NotificationSettings me={me} />
              ) : (
                <div className="space-y-6">
                  <div className="flex items-center gap-4">
                    <FernlyAvatar name={me.name} tint={tintForId(me.id)} size={64} />
                    <div className="min-w-0">
                      <h2 className="text-[20px] font-semibold tracking-[-0.02em]">
                        {me.name}
                      </h2>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[14px] text-muted-foreground">
                        {me.role === "pm" && <Shield className="h-4 w-4 text-[var(--fy-text)]" />}
                        {t(me.role === "pm" ? "Project Manager (PM)" : "Team Member")} ·{" "}
                        {workspaceName || "SKS Project"}
                      </p>
                    </div>
                  </div>

                  <dl className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-2xl bg-muted p-4">
                      <dt className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--fy-faint)]">
                        {t("Username")}
                      </dt>
                      <dd className="mt-1 text-[15px] font-semibold">
                        @{me.username || "member"}
                      </dd>
                    </div>
                    <div className="rounded-2xl bg-muted p-4">
                      <dt className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--fy-faint)]">
                        {t("Email")}
                      </dt>
                      <dd className="mt-1 truncate text-[15px] font-semibold">
                        {me.email}
                      </dd>
                    </div>
                    <div className="rounded-2xl bg-muted p-4">
                      <dt className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--fy-faint)]">
                        {t("Role")}
                      </dt>
                      <dd className="mt-1 text-[15px] font-semibold">
                        {me.role === "pm" ? "PM" : t("Member")}
                      </dd>
                    </div>
                    <div className="rounded-2xl bg-muted p-4">
                      <dt className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--fy-faint)]">
                        {t("Sign-in mode")}
                      </dt>
                      <dd className="mt-1 text-[15px] font-semibold capitalize">
                        {authMode === "password"
                          ? t("Workspace account")
                          : authMode === "access"
                            ? "Cloudflare Access"
                            : t("Development")}
                      </dd>
                    </div>
                  </dl>

                  {authMode === "password" && (
                    <div className="flex flex-wrap gap-2 border-t pt-5">
                      {me.is_system_admin === 1 && (
                        <ResetMemberPasswordDialog
                          memberId={me.id}
                          memberName={me.name}
                        />
                      )}
                      <button
                        type="button"
                        onClick={onLogout}
                        className="fy-ghost fy-focus inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-5 text-[14.5px] font-medium text-[var(--fy-rose)]"
                      >
                        <LogOut className="h-4 w-4" />
                        {t("Sign out")}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </FernlyCard>
      </div>
    </>
  );
}
