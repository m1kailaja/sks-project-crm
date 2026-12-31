import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type HTMLMotionProps,
  type Variants,
} from "motion/react";
import type { LucideIcon } from "lucide-react";
import { getInitials } from "@/lib/utils";

/* ---------------------------------------------------------- motion tokens */

export const E_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const E_P4: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const E_IN: [number, number, number, number] = [0.4, 0, 1, 1];
export const E_INOUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

export const viewV: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.06 } },
  exit: { opacity: 0, y: 12, transition: { duration: 0.18, ease: E_IN } },
};

export const cardV: Variants = {
  hidden: { opacity: 0, y: 28, scale: 0.985 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.65, ease: E_OUT } },
};

export const fileV: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: E_OUT } },
};

export const rowV: Variants = {
  hidden: { opacity: 0, x: 14 },
  show: (i: number) => ({
    opacity: 1,
    x: 0,
    transition: { duration: 0.45, ease: E_OUT, delay: 0.25 + i * 0.04 },
  }),
};

/* ------------------------------------------------------------ theme data */

export const TINTS = [
  "#f4c9b4",
  "#f6c6c2",
  "#cdeccf",
  "#cfd6f7",
  "#f5dfb5",
  "#e5d3f5",
  "#c9ebf0",
  "#fde2c4",
  "#d8eccb",
];

export const PICOS = ["api", "flow", "dash", "speed", "qa", "new"] as const;
export type Pico = (typeof PICOS)[number];

export const ACCENTS: { id: string; label: string; hex: string }[] = [
  { id: "#1d7347", label: "Forest", hex: "#1d7347" },
  { id: "#1f4fa8", label: "Ocean", hex: "#1f4fa8" },
  { id: "#0f766e", label: "Teal", hex: "#0f766e" },
  { id: "#b1491d", label: "Ember", hex: "#b1491d" },
];

export function tintForId(id: number | string): string {
  const num =
    typeof id === "number"
      ? id
      : [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return TINTS[Math.abs(num) % TINTS.length];
}

export function picoForId(id: number): Pico {
  return PICOS[Math.abs(id) % 5];
}

/* ------------------------------------------------------------ primitives */

export function FernlyLogo({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={3.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3.5" y="3.5" width="25" height="25" rx="8.5" />
      <path d="M16 23.5v-9" />
      <path d="M16 16c0-4.2 2.9-6.9 7-6.9 0 4.2-2.9 6.9-7 6.9Z" />
      <path d="M16 19c0-3.3-2.3-5.4-5.6-5.4 0 3.3 2.3 5.4 5.6 5.4Z" />
    </svg>
  );
}

export function FernlyAvatar({
  name,
  tint,
  size = 42,
  ring,
}: {
  name: string;
  tint: string;
  size?: number;
  ring?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-full font-semibold tracking-[0.02em] text-[rgb(19_26_21/0.8)]"
      style={{
        width: size,
        height: size,
        background: tint,
        fontSize: Math.max(10, Math.round(size * 0.31)),
        boxShadow: ring ? `0 0 0 2px ${ring}` : undefined,
      }}
    >
      {getInitials(name)}
    </span>
  );
}

export function FernlyAvatarStack({
  members,
  ring = "var(--card)",
  size = 28,
  max = 4,
}: {
  members: Array<{ id: number; name: string }>;
  ring?: string;
  size?: number;
  max?: number;
}) {
  const shown = members.slice(0, max);
  const extra = members.length - shown.length;
  return (
    <span className="flex items-center">
      {shown.map((m, i) => (
        <span key={m.id} className={i ? "-ml-[6px]" : ""} title={m.name}>
          <FernlyAvatar name={m.name} tint={tintForId(m.id)} size={size} ring={ring} />
        </span>
      ))}
      {extra > 0 && (
        <span
          className="-ml-[6px] grid place-items-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground"
          style={{ width: size, height: size, boxShadow: `0 0 0 2px ${ring}` }}
        >
          +{extra}
        </span>
      )}
    </span>
  );
}

export function Highlight({ text, q }: { text: string; q: string }) {
  const needle = q.trim().toLowerCase();
  if (!needle) return <>{text}</>;
  const i = text.toLowerCase().indexOf(needle);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + needle.length)}</mark>
      {text.slice(i + needle.length)}
    </>
  );
}

export function Magnetic({
  children,
  className = "",
  onClick,
  label,
  disabled,
  type = "button",
  style,
  ...buttonProps
}: {
  children: ReactNode;
  className?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  label?: string;
  disabled?: boolean;
  type?: "button" | "submit";
} & Omit<HTMLMotionProps<"button">, "children" | "className" | "onClick" | "type">) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 260, damping: 26, mass: 0.6 });
  const y = useSpring(my, { stiffness: 260, damping: 26, mass: 0.6 });
  return (
    <motion.button
      type={type}
      disabled={disabled}
      aria-label={label}
      onClick={onClick}
      {...buttonProps}
      style={{ ...style, x, y }}
      onPointerMove={(e) => {
        if (reduce || disabled || e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left - r.width / 2) * 0.22);
        my.set((e.clientY - r.top - r.height / 2) * 0.26);
      }}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      className={`fy-focus inline-flex h-11 sm:h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 sm:px-6 text-[14px] sm:text-[15px] font-medium transition-[background-color,box-shadow,color] duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      {children}
    </motion.button>
  );
}

export function RiseTitle({ text, id }: { text: string; id: string }) {
  const words = text.split(" ");
  let n = 0;
  return (
    <h1
      id={id}
      aria-label={text}
      className="text-[28px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-[34px] xl:text-[38px]"
    >
      {words.map((w, wi) => (
        <span key={wi}>
          {wi > 0 ? " " : null}
          <span
            aria-hidden="true"
            className="-mb-[0.08em] inline-block overflow-hidden pb-[0.08em] align-top"
          >
            {[...w].map((c, ci) => {
              const i = n++;
              return (
                <motion.span
                  key={ci}
                  className="inline-block"
                  initial={{ y: "110%" }}
                  animate={{ y: "0%" }}
                  transition={{ duration: 0.65, ease: E_P4, delay: 0.03 + i * 0.018 }}
                >
                  {c}
                </motion.span>
              );
            })}
          </span>
        </span>
      ))}
    </h1>
  );
}

export function ViewHead({
  title,
  sub,
  id,
  children,
}: {
  title: string;
  sub: string;
  id: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-0.5 sm:mb-6">
      <div className="min-w-0">
        <RiseTitle text={title} id={id} />
        <motion.p variants={fileV} className="mt-1.5 text-[14.5px] text-muted-foreground">
          {sub}
        </motion.p>
      </div>
      {children ? (
        <motion.div
          variants={fileV}
          className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto sm:gap-3"
        >
          {children}
        </motion.div>
      ) : null}
    </div>
  );
}

export function useCountUp(
  to: number,
  { duration = 1.0, delay = 0.2 }: { duration?: number; delay?: number } = {}
) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(reduce ? to : 0);
  const cur = useRef(reduce ? to : 0);
  const first = useRef(true);
  useEffect(() => {
    if (reduce) {
      cur.current = to;
      setV(to);
      return;
    }
    const c = animate(cur.current, to, {
      duration,
      delay: first.current ? delay : 0,
      ease: E_OUT,
      onUpdate: (x) => {
        cur.current = x;
        setV(x);
      },
    });
    first.current = false;
    return () => c.stop();
  }, [to, reduce, duration, delay]);
  return v;
}

export function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const v = useCountUp(value);
  return (
    <>
      {Math.round(v)}
      {suffix}
    </>
  );
}

export function FernlyCard({
  children,
  className = "",
  area,
  label,
  lift,
  as = "section",
}: {
  children: ReactNode;
  className?: string;
  area?: string;
  label?: string;
  lift?: boolean;
  as?: "section" | "article";
}) {
  const Comp = as === "article" ? motion.article : motion.section;
  return (
    <Comp
      variants={cardV}
      aria-label={label}
      whileHover={lift ? { y: -4, transition: { duration: 0.35, ease: E_OUT } } : undefined}
      style={area ? { gridArea: area } : undefined}
      className={`relative min-w-0 rounded-[20px] bg-card p-[18px] shadow-[var(--fy-shadow)] sm:p-5 ${className}`}
    >
      {children}
    </Comp>
  );
}

export function FernlyCardTitle({
  children,
  id,
  className = "",
}: {
  children: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <h2 id={id} className={`text-[18px] font-medium tracking-[-0.02em] ${className}`}>
      {children}
    </h2>
  );
}

export function FernlyChip({
  children,
  onClick,
  icon: Icon,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  icon: LucideIcon;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="fy-chip fy-focus inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors disabled:opacity-50"
    >
      <Icon className="h-[15px] w-[15px]" strokeWidth={2} />
      {children}
    </button>
  );
}

export function FernlySeg<T extends string>({
  options,
  value,
  onChange,
  label,
  id,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  id?: string;
}) {
  const autoId = useId();
  const key = id ?? autoId;
  return (
    <div
      role="group"
      aria-label={label}
      className="fy-noscroll relative inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-card p-[5px] shadow-[var(--fy-shadow)]"
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={`fy-focus-in relative h-9 sm:h-10 flex-none cursor-pointer whitespace-nowrap rounded-full px-4 sm:px-[18px] text-[13.5px] sm:text-sm font-medium transition-colors duration-200 ${
              on ? "text-[#f2f8f4]" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {on ? (
              <motion.span
                layoutId={`${key}-pill`}
                className="fy-primary absolute inset-0 rounded-full"
                transition={{ type: "spring", bounce: 0, duration: 0.4 }}
              />
            ) : null}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Digit({ d }: { d: number }) {
  return (
    <span className="inline-block h-[1.15em] overflow-hidden leading-[1.15]">
      <motion.span
        className="grid"
        initial={{ y: "0%" }}
        animate={{ y: `${-d * 10}%` }}
        transition={{ duration: 0.5, ease: E_OUT }}
      >
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <span key={n} className="h-[1.15em]">
            {n}
          </span>
        ))}
      </motion.span>
    </span>
  );
}
