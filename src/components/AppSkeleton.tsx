import type { AppTab } from "@/pages/OverviewPage";

function Block({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-xl bg-muted-foreground/10 ${className}`} />;
}

function PageSkeleton({ tab }: { tab: AppTab }) {
  if (tab === "my-tasks") {
    return (
      <>
        <div className="mt-7 flex flex-wrap gap-3">
          <Block className="h-11 min-w-48 flex-1 rounded-full" />
          <Block className="h-10 w-24 rounded-full" />
          <Block className="h-10 w-24 rounded-full" />
        </div>
        <div className="mt-5 space-y-3">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center gap-4 rounded-2xl bg-background p-4">
              <Block className="size-5 rounded-md" />
              <div className="min-w-0 flex-1 space-y-2">
                <Block className="h-4 w-2/3" />
                <Block className="h-3 w-1/3" />
              </div>
              <Block className="h-8 w-20 rounded-full" />
            </div>
          ))}
        </div>
      </>
    );
  }

  if (tab === "calendar") {
    return (
      <div className="mt-7 rounded-2xl bg-background p-4 sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <Block className="h-9 w-36 rounded-full" />
          <Block className="h-9 w-24 rounded-full" />
        </div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 42 }, (_, index) => (
            <Block key={index} className="h-16 rounded-lg sm:h-24" />
          ))}
        </div>
      </div>
    );
  }

  if (tab === "projects") {
    return (
      <div className="mt-7 grid gap-4 xl:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="space-y-4 rounded-2xl bg-background p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 space-y-2">
                <Block className="h-5 w-2/3" />
                <Block className="h-3 w-1/3" />
              </div>
              <Block className="size-8 rounded-full" />
            </div>
            <Block className="h-3 w-full rounded-full" />
            <div className="grid grid-cols-3 gap-3">
              <Block className="h-16 rounded-xl" />
              <Block className="h-16 rounded-xl" />
              <Block className="h-16 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (tab === "team") {
    return (
      <>
        <div className="mt-7 flex gap-3">
          <Block className="h-11 flex-1 rounded-full" />
          <Block className="h-10 w-32 rounded-full" />
        </div>
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="space-y-4 rounded-2xl bg-background p-5">
              <div className="flex items-center gap-3">
                <Block className="size-12 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Block className="h-4 w-1/2" />
                  <Block className="h-3 w-1/3" />
                </div>
              </div>
              <Block className="h-2 w-full rounded-full" />
              <Block className="h-16 w-full rounded-xl" />
            </div>
          ))}
        </div>
      </>
    );
  }

  if (tab === "vault") {
    return (
      <>
        <div className="mt-7 flex flex-wrap gap-3">
          <Block className="h-11 min-w-48 flex-1 rounded-full" />
          <Block className="h-11 w-40 rounded-full" />
          <Block className="h-11 w-32 rounded-full" />
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="space-y-4 rounded-2xl bg-background p-5">
              <Block className="h-4 w-2/3" />
              <Block className="h-6 w-full" />
              <Block className="h-3 w-1/2" />
              <Block className="h-9 w-32 rounded-full" />
            </div>
          ))}
        </div>
      </>
    );
  }

  if (tab === "help") {
    return (
      <div className="mt-7 grid gap-4 xl:grid-cols-[0.8fr_1.2fr]">
        <Block className="h-[34rem] rounded-2xl" />
        <Block className="h-[34rem] rounded-2xl" />
      </div>
    );
  }

  if (tab === "settings") {
    return (
      <div className="mt-7 max-w-3xl space-y-4">
        {[1, 2, 3].map((item) => (
          <div key={item} className="space-y-4 rounded-2xl bg-background p-5">
            <Block className="h-5 w-1/3" />
            <Block className="h-10 w-full rounded-xl" />
            <Block className="h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  if (tab === "workspaces") {
    return (
      <div className="mt-7 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4 rounded-2xl bg-background p-5">
          <Block className="h-6 w-40" />
          {[1, 2, 3].map((item) => (
            <Block key={item} className="h-16 w-full rounded-xl" />
          ))}
        </div>
        <div className="space-y-4 rounded-2xl bg-background p-5">
          <Block className="h-6 w-40" />
          {[1, 2, 3, 4].map((item) => (
            <Block key={item} className="h-10 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Block key={index} className="h-32 rounded-2xl" />
        ))}
      </div>
      <div className="mt-5 grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <Block className="h-72 rounded-2xl" />
        <Block className="h-72 rounded-2xl" />
      </div>
    </>
  );
}

export function AppSkeleton({ tab = "overview" }: { tab?: AppTab }) {
  return (
    <div role="status" aria-label="Loading workspace" className="min-h-screen bg-background p-3 sm:p-5">
      <span className="sr-only">Loading workspace…</span>
      <div className="mx-auto flex min-h-[calc(100vh-1.5rem)] max-w-[100rem] gap-4">
        <aside className="hidden w-[228px] flex-none flex-col gap-6 rounded-[26px] bg-muted p-5 lg:flex">
          <div className="flex items-center gap-3">
            <Block className="h-10 w-10 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Block className="h-4 w-28" />
              <Block className="h-3 w-20" />
            </div>
          </div>
          <div className="space-y-3 pt-5">
            {Array.from({ length: tab === "workspaces" ? 8 : 7 }, (_, index) => (
              <Block key={index} className="h-10 w-full rounded-lg" />
            ))}
          </div>
          <Block className="mt-auto h-36 w-full rounded-2xl" />
        </aside>
        <main className="min-w-0 flex-1 rounded-[26px] bg-muted p-4 pb-20 sm:p-6 lg:pb-6">
          <div className="flex items-center justify-between gap-4">
            <Block className="h-10 w-40 rounded-full" />
            <Block className="h-10 w-10 rounded-full" />
          </div>
          <div className="mt-8 space-y-3">
            <Block className="h-7 w-48" />
            <Block className="h-4 w-72 max-w-full" />
          </div>
          <PageSkeleton tab={tab} />
        </main>
      </div>
      <div className="fixed inset-x-3 bottom-3 flex justify-around rounded-2xl bg-muted p-3 lg:hidden">
        {[1, 2, 3, 4].map((item) => (
          <Block key={item} className="h-9 w-12 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
