import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-[18px] border border-[var(--line)] bg-[var(--surface)] shadow-[0_12px_36px_rgb(31_48_38_/_6%)]",
        className,
      )}
      {...props}
    />
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  size?: "sm" | "md" | "lg";
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg border font-bold transition-[background-color,border-color,color,transform,box-shadow] enabled:hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-45",
        variant === "primary" &&
          "border-[#214d3b] bg-[#214d3b] text-white shadow-[0_5px_14px_rgb(33_77_59_/_18%)] enabled:hover:bg-[#173d2f]",
        variant === "secondary" &&
          "border-[#9c9a90] bg-[#fffefa] text-[#26382f] enabled:hover:border-[#214d3b] enabled:hover:bg-[#f3f7f4]",
        variant === "quiet" && "border-transparent bg-transparent text-[#315b4b] enabled:hover:bg-[#e5eee9]",
        variant === "danger" && "border-[#bd827b] bg-[#fff8f6] text-[#8d332b] enabled:hover:bg-[#fce9e5]",
        size === "sm" && "min-h-9 px-3 py-1.5 text-xs",
        size === "md" && "min-h-11 px-4 py-2 text-sm",
        size === "lg" && "min-h-12 px-5 py-2.5 text-[0.94rem]",
        className,
      )}
      {...props}
    />
  );
});

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-bold text-[#26382f]">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-xs font-semibold text-[var(--danger)]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-xs leading-5 text-[var(--muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export const inputClassName =
  "min-h-11 w-full rounded-lg border border-[#b9b5aa] bg-[#fffefa] px-3 py-2 text-sm text-[var(--ink)] shadow-[inset_0_1px_2px_rgb(20_33_61_/_4%)] placeholder:text-[#898b86] focus:border-[#356a56] focus:ring-2 focus:ring-[#bad3c8]";

export function StatusPill({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.7rem] font-extrabold leading-none",
        tone === "neutral" && "border-[#d4d0c5] bg-[#f5f2e9] text-[#5d625d]",
        tone === "success" && "border-[#b7d2c5] bg-[#e9f3ee] text-[#255b47]",
        tone === "warning" && "border-[#e8c98b] bg-[#fff3d9] text-[#7b520d]",
        tone === "danger" && "border-[#e4b3ac] bg-[#fae8e5] text-[#8d332b]",
        tone === "info" && "border-[#b5d0d1] bg-[#e6f1f1] text-[#225e62]",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <Card className="grid min-h-72 place-items-center border-dashed px-6 py-12 text-center">
      <div className="max-w-md">
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-[#e6eee9] text-[#225b48]">{icon}</div>
        <h2 className="font-serif text-xl font-semibold text-[#173b2f]">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{description}</p>
        {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
      </div>
    </Card>
  );
}
