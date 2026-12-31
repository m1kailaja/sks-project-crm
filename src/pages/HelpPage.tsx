import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, LifeBuoy, Send } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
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
      setError(reason instanceof Error ? reason.message : "Could not load help requests.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!recipientId || !message.trim()) {
      setError("Choose a teammate and enter a message.");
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
      setError(reason instanceof Error ? reason.message : "Could not send the help request.");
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
      setError(reason instanceof Error ? reason.message : "Could not send your reply.");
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
      setError(reason instanceof Error ? reason.message : "Could not resolve this request.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Ask for help</h1>
        <p className="text-sm text-muted-foreground">
          Start a private conversation with a teammate or Miki. Only the people in the thread can read it.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <LifeBuoy className="size-4 text-primary" />
            New help request
          </CardTitle>
          <CardDescription>Choose who can help and include the task if it is relevant.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="help-recipient">Ask a teammate</Label>
                <select
                  id="help-recipient"
                  required
                  value={recipientId}
                  onChange={(event) => setRecipientId(event.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                >
                  <option value="">Choose someone</option>
                  {members.filter((member) => member.id !== me.id).map((member) => (
                    <option key={member.id} value={member.id}>{member.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="help-task">Related task (optional)</Label>
                <select
                  id="help-task"
                  value={taskId}
                  onChange={(event) => setTaskId(event.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                >
                  <option value="">No task selected</option>
                  {tasks.map((task) => (
                    <option key={task.id} value={task.id}>{task.title}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="help-message">What do you need help with?</Label>
              <textarea
                id="help-message"
                required
                maxLength={4000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Share what you tried, what is blocked, and what kind of help would be useful."
                className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <Button type="submit" disabled={submitting || members.length < 2}>
              <Send className="size-4" />
              {submitting ? "Sending..." : "Send private request"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {error && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
          {error}
        </p>
      )}

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Your help conversations</h2>
        {requests.length === 0 ? (
          <Card className="py-8">
            <CardContent className="text-center text-sm text-muted-foreground">
              No help conversations yet.
            </CardContent>
          </Card>
        ) : requests.map((request) => (
          <Card key={request.id} className="gap-3">
            <CardHeader className="pb-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-sm">
                    {request.requester_id === me.id
                      ? `To ${request.recipient_name}`
                      : `From ${request.requester_name}`}
                  </CardTitle>
                  <CardDescription className="mt-1">
                    {request.task_title ? `Related task: ${request.task_title}` : "General request"}
                  </CardDescription>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                  request.status === "open" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                }`}>
                  {request.status === "open" ? "Open" : "Resolved"}
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <ol className="space-y-2">
                {request.messages.map((item) => (
                  <li key={item.id} className="rounded-lg bg-muted/50 px-3 py-2.5">
                    <div className="mb-1 flex justify-between gap-2 text-xs">
                      <span className="font-semibold">{item.sender_id === me.id ? "You" : item.sender_name}</span>
                      <time className="text-muted-foreground">{new Date(item.created_at).toLocaleString()}</time>
                    </div>
                    <p className="whitespace-pre-wrap text-sm">{item.body}</p>
                  </li>
                ))}
              </ol>
              <div className="space-y-2 border-t pt-3">
                <Label htmlFor={`reply-${request.id}`}>Reply privately</Label>
                <textarea
                  id={`reply-${request.id}`}
                  value={replyDrafts[request.id] ?? ""}
                  maxLength={4000}
                  onChange={(event) => setReplyDrafts((drafts) => ({
                    ...drafts,
                    [request.id]: event.target.value,
                  }))}
                  placeholder="Write a reply..."
                  className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={busyId === request.id || !(replyDrafts[request.id] ?? "").trim()}
                    onClick={() => void handleReply(request)}
                  >
                    <Send className="size-3.5" />
                    Reply
                  </Button>
                  {request.status === "open" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === request.id}
                      onClick={() => void handleResolve(request)}
                    >
                      <CheckCircle2 className="size-3.5" />
                      Resolve
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
