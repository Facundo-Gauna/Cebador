"use client";

import {
  cloneElement,
  forwardRef,
  isValidElement,
  useEffect,
  useId,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";

export function cn(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(" ");
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, className, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors select-none",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mate-600",
        "disabled:opacity-50 disabled:pointer-events-none",
        size === "sm" && "min-h-9 px-3 text-sm",
        size === "md" && "min-h-11 px-4",
        size === "lg" && "min-h-12 px-5 text-lg",
        variant === "primary" && "bg-primary text-white hover:bg-primary-hover",
        variant === "secondary" && "bg-mate-100 text-mate-800 hover:bg-mate-200",
        variant === "outline" && "border border-cream-300 bg-surface text-mate-800 hover:bg-cream-50",
        variant === "ghost" && "text-mate-700 hover:bg-mate-50",
        variant === "danger" && "bg-danger text-white hover:bg-danger-hover",
        className,
      )}
      {...props}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  );
});

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn("animate-spin", className ?? "size-5")} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity=".25" strokeWidth="4" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

const field =
  "w-full rounded-lg border border-cream-300 bg-surface px-3 py-2.5 text-base text-gray-900 placeholder:text-gray-400 focus:border-mate-500 focus:outline-none focus:ring-2 focus:ring-mate-200 disabled:bg-cream-50";

export const Input = forwardRef<HTMLInputElement, ComponentProps<"input">>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(field, "min-h-11", className)} {...props} />;
});

function fit(el: HTMLTextAreaElement | null) {
  if (!el) return;
  // Grow with the text up to most of the screen; past that it scrolls.
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight + 2, Math.round(window.innerHeight * 0.6))}px`;
}

/** Grows as the person types, so long answers stay readable without scrolling inside a small box. */
export const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<"textarea">>(function Textarea(
  { className, onInput, ...props },
  ref,
) {
  const inner = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => fit(inner.current), [props.value]);
  useEffect(() => {
    const onResize = () => fit(inner.current);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return (
    <textarea
      ref={(el) => {
        inner.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      className={cn(field, "min-h-24 resize-y", className)}
      onInput={(e) => {
        fit(e.currentTarget);
        onInput?.(e);
      }}
      {...props}
    />
  );
});

export const Select = forwardRef<HTMLSelectElement, ComponentProps<"select">>(function Select(
  { className, ...props },
  ref,
) {
  return <select ref={ref} className={cn(field, "min-h-11 pr-8", className)} {...props} />;
});

export function Label({ className, htmlFor, children, ...props }: ComponentProps<"label"> & { htmlFor: string }) {
  return (
    <label {...props} htmlFor={htmlFor} className={cn("block text-sm font-medium text-gray-800 mb-1", className)}>
      {children}
    </label>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
}) {
  // Every label points at its control: use the given id, the child's own id, or a generated one.
  const autoId = useId();
  const childId = isValidElement<{ id?: string }>(children) ? children.props.id : undefined;
  const id = htmlFor ?? childId ?? autoId;
  const control =
    !htmlFor && !childId && isValidElement<{ id?: string }>(children) ? cloneElement(children, { id }) : children;
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {control}
      {hint && !error && <p className="text-xs text-gray-500">{hint}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input
        type="checkbox"
        className="size-5 accent-mate-600"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-xl border border-cream-200 bg-surface shadow-sm", className)} {...props} />;
}

export function Badge({
  tone = "gray",
  children,
}: {
  tone?: "gray" | "green" | "yellow" | "red" | "blue";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        tone === "gray" && "bg-gray-100 text-gray-700",
        tone === "green" && "bg-mate-100 text-mate-800",
        tone === "yellow" && "bg-amber-100 text-amber-800",
        tone === "red" && "bg-red-100 text-red-800",
        tone === "blue" && "bg-sky-100 text-sky-800",
      )}
    >
      {children}
    </span>
  );
}

export function Alert({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "error" | "success" | "warning";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-lg px-3 py-2 text-sm",
        tone === "info" && "bg-sky-50 text-sky-900",
        tone === "error" && "bg-red-50 text-red-800",
        tone === "success" && "bg-mate-50 text-mate-800",
        tone === "warning" && "bg-amber-50 text-amber-900",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Modal built on the native <dialog> element (focus trap and Esc for free). */
export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn(
        "m-auto w-[calc(100%-1.5rem)] rounded-xl bg-surface p-0 shadow-xl",
        wide ? "max-w-2xl" : "max-w-md",
      )}
    >
      {open && (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="-m-2 rounded-lg p-2 text-gray-500 hover:bg-gray-100"
              aria-label="Cerrar"
            >
              ✕
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Logo({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo.svg" alt="" className={className ?? "size-8"} />;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-cream-300 p-8 text-center text-gray-500">{children}</div>;
}
