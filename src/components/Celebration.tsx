import { useEffect, useState } from "react";
import { PartyPopper, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const COLORS = [
  "#4f46e5",
  "#10b981",
  "#f59e0b",
  "#0ea5e9",
  "#ec4899",
  "#8b5cf6",
];

interface Piece {
  id: number;
  left: string;
  color: string;
  driftX: string;
  duration: string;
  delay: string;
  size: number;
}

function buildPieces(): Piece[] {
  return Array.from({ length: 36 }, (_, i) => ({
    id: i,
    left: `${(i * 2.8 + (i % 5) * 1.1) % 98}%`,
    color: COLORS[i % COLORS.length],
    driftX: `${((i % 9) - 4) * 24}px`,
    duration: `${1.9 + (i % 5) * 0.25}s`,
    delay: `${(i % 6) * 0.08}s`,
    size: 6 + (i % 3) * 2,
  }));
}

export function CelebrationOverlay({
  message,
  onDone,
}: {
  message: string | null;
  onDone: () => void;
}) {
  const [pieces] = useState<Piece[]>(() => buildPieces());

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(onDone, 3600);
    return () => window.clearTimeout(timer);
  }, [message, onDone]);

  if (!message) return null;

  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
        aria-hidden="true"
      >
        {pieces.map((p) => (
          <span
            key={p.id}
            className="animate-confetti absolute top-0 rounded-xs"
            style={{
              left: p.left,
              width: `${p.size}px`,
              height: `${p.size}px`,
              backgroundColor: p.color,
              ["--drift-x" as string]: p.driftX,
              ["--fall-duration" as string]: p.duration,
              ["--fall-delay" as string]: p.delay,
            }}
          />
        ))}
      </div>
      <div
        role="status"
        aria-live="polite"
        className="fixed right-4 bottom-4 z-50 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 shadow-lg"
      >
        <PartyPopper className="size-5 shrink-0 text-emerald-600" aria-hidden="true" />
        <span>{message}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onDone}
          className="text-emerald-700 hover:bg-emerald-100"
          aria-label="Dismiss celebration"
        >
          <X className="size-4" />
        </Button>
      </div>
    </>
  );
}
