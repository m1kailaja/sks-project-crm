import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import type { ProjectSummary } from "@/lib/types";

const FILE_TYPES = ["Report", "Slides", "Design", "Repo", "Folder", "Other"];

export function AddFileDialog({
  projects,
  onCreated,
}: {
  projects: ProjectSummary[];
  onCreated: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState<string>("none");
  const [type, setType] = useState<string>("Report");
  const [driveUrl, setDriveUrl] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    if (!driveUrl.trim() && !repoUrl.trim()) {
      setError("Provide at least a Google Drive link or a Git repository link.");
      return;
    }
    setSubmitting(true);
    try {
      await api.createFile({
        title: title.trim(),
        project_id: projectId === "none" ? null : Number(projectId),
        type: type || null,
        drive_url: driveUrl.trim() || null,
        repo_url: repoUrl.trim() || null,
      });
      setTitle("");
      setProjectId("none");
      setType("Report");
      setDriveUrl("");
      setRepoUrl("");
      setOpen(false);
      await onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save vault link.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" />
          <span>Add Vault Link</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save a link to the Project Vault</DialogTitle>
          <DialogDescription>
            Store Google Drive files or Git repositories so teammates can find past work in seconds.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="file-title">Title</Label>
            <Input
              id="file-title"
              placeholder="e.g., Final Demo Deck (Spring 2026)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="file-project">Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger id="file-project">
                  <SelectValue placeholder="Optional project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">General / Archived</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="file-type">Type</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger id="file-type">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {FILE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="file-drive">Google Drive URL</Label>
            <Input
              id="file-drive"
              type="url"
              placeholder="https://drive.google.com/..."
              value={driveUrl}
              onChange={(e) => setDriveUrl(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="file-repo">Git Repository URL</Label>
            <Input
              id="file-repo"
              type="url"
              placeholder="https://github.com/..."
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
            />
          </div>
          {error && (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save link"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
