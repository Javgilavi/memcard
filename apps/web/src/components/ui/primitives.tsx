import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

// btn-* classes (globals.css) give the raised ones a ledge that sinks when pressed.
const variants: Record<Variant, string> = {
  primary: "btn-primary btn-raised bg-signal text-on-signal hover:brightness-95",
  secondary:
    "btn-secondary btn-raised border border-line bg-surface text-ink hover:border-ink-muted",
  ghost: "text-ink hover:bg-surface",
  danger: "btn-danger btn-raised border border-line text-signal-text hover:border-signal",
};

export function buttonClass(variant: Variant = "primary", extra = "") {
  return `btn inline-flex items-center justify-center gap-2 rounded-sm px-4 py-2 text-sm font-semibold disabled:opacity-60 ${variants[variant]} ${extra}`;
}

export function Label({ children, ...props }: ComponentProps<"label">) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: callers pass htmlFor
    <label className="block text-sm font-semibold text-ink" {...props}>
      {children}
    </label>
  );
}

const fieldClass =
  "mt-1 block w-full rounded-sm border border-line bg-surface px-3 py-2 text-ink placeholder:text-ink-muted focus:border-ink-muted";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={`${fieldClass} ${props.className ?? ""}`} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea {...props} className={`${fieldClass} ${props.className ?? ""}`} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={`${fieldClass} ${props.className ?? ""}`} />;
}

export function FieldError({ message, id }: { message?: string; id?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm text-signal-text" role="alert">
      {message}
    </p>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-line pb-2">
      <h2 className="text-xl font-bold">{children}</h2>
      {action}
    </div>
  );
}

export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`font-mono text-xs tracking-tight text-ink-muted ${className}`}>
      {children}
    </span>
  );
}
