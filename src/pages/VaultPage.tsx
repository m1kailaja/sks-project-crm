import { useEffect, useState } from "react";
import {
  ExternalLink,
  FolderArchive,
  GitBranch,
  HardDrive,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AddFileDialog } from "@/components/AddFileDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import type { Member, ProjectSummary, VaultFile } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/utils";

const TYPE_OPTIONS = ["Report", "Slides", "Design", "Repo", "Folder", "Other"];

export function VaultPage({
  me,
  projects,
  initialProjectFilter = "all",
  onClearInitialFilter,
}: {
  me: Member;
  projects: ProjectSummary[];
  initialProjectFilter?: string;
  onClearInitialFilter?: () => void;
}) {
  const isPM = me.role === "pm";
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState(initialProjectFilter);
  const [typeFilter, setTypeFilter] = useState("all");
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setProjectFilter(initialProjectFilter);
  }, [initialProjectFilter]);

  async function loadFiles(q = query, pid = projectFilter, type = typeFilter) {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getFiles({ q, project_id: pid, type });
      setFiles(res.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load vault files.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadFiles(query, projectFilter, typeFilter);
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, projectFilter, typeFilter]);

  async function handleDelete(file: VaultFile) {
    if (!window.confirm(`Delete "${file.title}" from the vault?`)) return;
    try {
      await api.deleteFile(file.id);
      await loadFiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete file.");
    }
  }

  const hasActiveFilter =
    Boolean(query.trim()) || projectFilter !== "all" || typeFilter !== "all";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Project Vault</h1>
          <p className="text-sm text-muted-foreground">
            Find any past deck, report, Drive folder, or Git repository in seconds.
          </p>
        </div>
        <AddFileDialog projects={projects} onCreated={() => loadFiles()} />
      </div>

      {/* Instant Search & Filter Bar */}
      <Card className="py-4">
        <CardContent className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search vault files"
              placeholder="Search title, project, semester, type, uploader, or URL..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={projectFilter}
              onValueChange={(v) => {
                setProjectFilter(v);
                onClearInitialFilter?.();
              }}
            >
              <SelectTrigger className="w-48" aria-label="Filter by project">
                <SelectValue placeholder="All projects" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All projects</SelectItem>
                <SelectItem value="unassigned">General / Archived</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-36" aria-label="Filter by type">
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {TYPE_OPTIONS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasActiveFilter && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setProjectFilter("all");
                  setTypeFilter("all");
                  onClearInitialFilter?.();
                }}
              >
                <X className="size-3.5" />
                <span>Clear</span>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <Card key={n} className="h-36 animate-pulse bg-slate-100/70" />
          ))}
        </div>
      ) : files.length === 0 ? (
        <Card className="py-12">
          <CardContent className="text-center space-y-2">
            <FolderArchive className="mx-auto size-9 text-muted-foreground/50" />
            <p className="font-medium">No vault links found</p>
            <p className="text-sm text-muted-foreground">
              {hasActiveFilter
                ? "Try clearing your search or changing filters."
                : "Save your first Google Drive or Git repository link above."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {files.map((file) => (
            <Card key={file.id} className="flex flex-col justify-between gap-4">
              <CardHeader className="pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {file.type && <Badge variant="secondary">{file.type}</Badge>}
                      {file.project_semester && (
                        <Badge variant="outline" className="text-[11px]">
                          {file.project_semester}
                        </Badge>
                      )}
                    </div>
                    <CardTitle className="text-base leading-snug">
                      {file.title}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {file.project_name || "General / Archived"}
                      {file.uploaded_by_name ? ` · Added by ${file.uploaded_by_name}` : ""}
                    </CardDescription>
                  </div>
                  {isPM && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-rose-600 shrink-0"
                      aria-label={`Delete file ${file.title}`}
                      onClick={() => handleDelete(file)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="flex flex-wrap items-center gap-2 border-t pt-3">
                {isSafeHttpUrl(file.drive_url) && (
                  <Button asChild variant="outline" size="sm">
                    <a href={file.drive_url!} target="_blank" rel="noreferrer">
                      <HardDrive className="size-3.5 text-amber-600" />
                      <span>Open Drive</span>
                      <ExternalLink className="size-3" />
                    </a>
                  </Button>
                )}
                {isSafeHttpUrl(file.repo_url) && (
                  <Button asChild variant="outline" size="sm">
                    <a href={file.repo_url!} target="_blank" rel="noreferrer">
                      <GitBranch className="size-3.5 text-slate-700" />
                      <span>Open Git</span>
                      <ExternalLink className="size-3" />
                    </a>
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
