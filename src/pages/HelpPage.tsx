import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, LifeBuoy, Send } from "lucide-react";
import {
  FernlyAvatar,
  FernlyCard,
  FernlyCardTitle,
  ViewHead,
  tintForId,
} from "@/components/fernly/primitives";
import { api } from "@/lib/api";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/lib/i18n";
import type { HelpRequest, Member, TaskItem } from "@/lib/types";

export function HelpPage({
  me,
  members,
  tasks,
}: {
  me: Member;
  members: Member[];
  tasks: TaskItem[];
}) {
  const { t, language } = useLanguage();
  const [requests, setRequests] = useState<HelpRequest[]>([]);
  const [recipientId, setRecipientId] = useState("");
  const [taskId, setTaskId] = useState("");
  const [message, setMessage] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await api.getHelpRequests();
      setRequests(result.requests);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : t("Could not load help requests.")
      );
    }
  }, [t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!recipientId || !message.trim()) {
      setError(t("Choose a teammate and enter a message."));
      return;
    }
    setSubmitting(true);
    try {
      await api.createHelpRequest({
        recipient_id: Number(recipientId),
        task_id: taskId ? Number(taskId) : null,
        message: message.trim(),
      });
      setMessage("");
      setTaskId("");
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : t("Could not send the help request.")
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReply(request: HelpRequest) {
    const body = (replyDrafts[request.id] ?? "").trim();
    if (!body) return;
    setError(null);
    setBusyId(request.id);
    try {
      await api.replyToHelpRequest(request.id, body);
      setReplyDrafts((drafts) => ({ ...drafts, [request.id]: "" }));
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not send your reply."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleResolve(request: HelpRequest) {
    setError(null);
    setBusyId(request.id);
    try {
      await api.resolveHelpRequest(request.id);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : t("Could not resolve this request.")
      );
    } finally {
      setBusyId(null);
    }
  }

  const inputCls =
    "w-full rounded-xl border-[1.5px] border-border bg-muted px-3.5 py-2.5 text-sm text-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-[var(--fy-600)]";

  return (
    <>
      <ViewHead
        title={t("Ask for help")}
        sub={t("Start a private conversation with a teammate or PM. Only participants in the thread can read it.")}
        id="fy-h-help"
      />

      <div className="grid gap-5 xl:grid-cols-5">
        <FernlyCard className="xl:col-span-2 xl:self-start" label={t("New help request")}>
          <FernlyCardTitle className="flex items-center gap-2">
            <LifeBuoy className="size-5 text-[var(--fy-text)]" />
            {t("New help request")}
          </FernlyCardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("Choose who can help and link a task if it is relevant.")}
          </p>

          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="help-recipient">{t("Ask a teammate")}</Label>
              <select
                id="help-recipient"
                required
                value={recipientId}
                onChange={(event) => setRecipientId(event.target.value)}
                className={inputCls}
              >
                <option value="">{t("Choose someone")}</option>
                {members
                  .filter((member) => member.id !== me.id)
                  .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="help-task">{t("Related task (optional)")}</Label>
              <select
                id="help-task"
                value={taskId}
                onChange={(event) => setTaskId(event.target.value)}
                className={inputCls}
              >
                <option value="">{t("No task selected")}</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="help-message">{t("What do you need help with?")}</Label>
              <textarea
                id="help-message"
                required
                maxLength={4000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder={t("Share what you tried, what is blocked, and how they can help.")}
                className={`${inputCls} min-h-28 resize-none`}
              />
            </div>
            <button
              type="submit"
              disabled={submitting || members.length < 2}
              className="fy-primary fy-focus inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-medium disabled:opacity-50"
            >
              <Send className="size-4" />
              {submitting ? t("Sending...") : t("Send private request")}
            </button>
          </form>
        </FernlyCard>

        <div className="space-y-4 xl:col-span-3">
          {error && (
            <p
              role="alert"
              className="rounded-2xl border border-[var(--fy-rose)]/30 bg-[var(--fy-rose-bg)] px-4 py-2.5 text-sm font-medium text-[var(--fy-rose)]"
            >
              {error}
            </p>
          )}

          {requests.length === 0 ? (
            <FernlyCard className="py-12">
              <div className="text-center space-y-2">
                <LifeBuoy className="mx-auto size-9 text-muted-foreground/50" />
                <p className="font-semibold">{t("No help conversations yet")}</p>
                <p className="text-sm text-muted-foreground">
                  {t("Send a private request on the left whenever you get stuck.")}
                </p>
              </div>
            </FernlyCard>
          ) : (
            requests.map((request) => {
              const otherName =
                request.requester_id === me.id
                  ? request.recipient_name
                  : request.requester_name;
              const otherId =
                request.requester_id === me.id
                  ? request.recipient_id
                  : request.requester_id;

              return (
                <FernlyCard key={request.id} className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <FernlyAvatar
                        name={otherName}
                        tint={tintForId(otherId)}
                        size={40}
                      />
                      <div>
                        <h3 className="text-[15.5px] font-semibold">
                          {request.requester_id === me.id
                            ? t("To {name}", { name: request.recipient_name })
                            : t("From {name}", { name: request.requester_name })}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {request.task_title
                            ? t("Related task: {title}", { title: request.task_title })
                            : t("General request")}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        request.status === "open"
                          ? "bg-[var(--fy-amber-bg)] text-[var(--fy-amber)]"
                          : "bg-[var(--fy-soft)] text-[var(--fy-text)]"
                      }`}
                    >
                      {request.status === "open" ? t("Open") : t("Resolved")}
                    </span>
                  </div>

                  <ol className="space-y-2">
                    {request.messages.map((item) => (
                      <li
                        key={item.id}
                        className={`rounded-2xl px-3.5 py-2.5 ${
                          item.sender_id === me.id
                            ? "bg-[var(--fy-soft)]"
                            : "bg-muted"
                        }`}
                      >
                        <div className="mb-1 flex justify-between gap-2 text-xs">
                          <span className="font-semibold">
                            {item.sender_id === me.id ? t("You") : item.sender_name}
                          </span>
                          <time className="text-[var(--fy-faint)]">
                            {new Date(item.created_at).toLocaleString(language === "id" ? "id-ID" : "en-US")}
                          </time>
                        </div>
                        <p className="whitespace-pre-wrap text-sm">{item.body}</p>
                      </li>
                    ))}
                  </ol>

                  <div className="space-y-2.5 border-t pt-3.5">
                    <Label htmlFor={`reply-${request.id}`} className="text-xs">
                      {t("Reply privately")}
                    </Label>
                    <textarea
                      id={`reply-${request.id}`}
                      value={replyDrafts[request.id] ?? ""}
                      maxLength={4000}
                      onChange={(event) =>
                        setReplyDrafts((drafts) => ({
                          ...drafts,
                          [request.id]: event.target.value,
                        }))
                      }
                      placeholder={t("Write a reply...")}
                      className={`${inputCls} min-h-20 resize-none`}
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={
                          busyId === request.id ||
                          !(replyDrafts[request.id] ?? "").trim()
                        }
                        onClick={() => void handleReply(request)}
                        className="fy-primary fy-focus inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
                      >
                        <Send className="size-3.5" />
                        {t("Reply")}
                      </button>
                      {request.status === "open" && (
                        <button
                          type="button"
                          disabled={busyId === request.id}
                          onClick={() => void handleResolve(request)}
                          className="fy-chip fy-focus inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
                        >
                          <CheckCircle2 className="size-3.5" />
                          {t("Resolve")}
                        </button>
                      )}
                    </div>
                  </div>
                </FernlyCard>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
