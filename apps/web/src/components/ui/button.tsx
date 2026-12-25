import type { ComponentProps, ReactNode } from "react";

type Variant = "solid" | "quiet" | "signal";

type ButtonProps = ComponentProps<"button"> & { variant?: Variant; loading?: boolean };

export function Button({
  variant = "solid",
  loading = false,
  className = "",
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <span className="spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  tip = label,
  variant = "quiet",
  className = "",
  children,
  ...props
}: Omit<ButtonProps, "aria-label" | "title"> & { label: string; tip?: string }) {
  return (
    <Button
      variant={variant}
      className={`btn-icon ${className}`}
      aria-label={label}
      data-tip={tip}
      {...props}
    >
      {children}
    </Button>
  );
}

export function PianoKey({
  pressed,
  sounding,
  ...props
}: ComponentProps<"button"> & { pressed?: boolean; sounding?: boolean }) {
  return (
    <button
      type="button"
      className="piano-key"
      aria-pressed={pressed}
      data-sounding={sounding || undefined}
      {...props}
    />
  );
}

export function Keycap({ children }: { children: ReactNode }) {
  return <kbd className="keycap">{children}</kbd>;
}
