import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { explorerTx } from "@/lib/format";
import { toast } from "@/components/ui/toast";
import { ProgramRefused } from "@/lib/chain";

export function Stat({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="figure text-2xl leading-8">{value}</span>
      {sub != null && <span className="text-sm text-muted-foreground">{sub}</span>}
    </div>
  );
}

export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-card p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {title && <h2 className="text-base font-medium">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** The mark for a value not read yet, or not existing yet. Never a stand-in number. */
export const NONE = "\u2014";
export function Unread() {
  return <span className="text-muted-foreground">{NONE}</span>;
}

export function TxLink({ sig, children, iconOnly }: { sig: string | null | undefined; children?: ReactNode; iconOnly?: boolean }) {
  if (!sig) return <Unread />;
  return (
    <a
      href={explorerTx(sig)}
      target="_blank"
      rel="noreferrer"
      aria-label={iconOnly ? `Transaction ${sig.slice(0, 6)} on the explorer` : undefined}
      className="num inline-flex items-center gap-1 rounded-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
    >
      {iconOnly ? null : children ?? `${sig.slice(0, 6)}…`}
      <ExternalLink className="size-3" />
    </a>
  );
}

export function Side({ side }: { side: "long" | "short" }) {
  return <span className={side === "long" ? "text-long" : "text-short"}>{side === "long" ? "Long" : "Short"}</span>;
}

export function Reading({ what = "Reading the chain" }: { what?: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{what}</p>;
}

/** Toast for a finished write, or for the program's refusal in its own words. */
export function reportTx(title: string, sig: string) {
  toast.add({ title, type: "success", actionProps: { children: "View", onClick: () => window.open(explorerTx(sig), "_blank") } });
}
export function reportError(title: string, e: unknown) {
  const err = e as Error;
  const rejected = /reject|declined|cancel/i.test(err?.message ?? "");
  toast.add({
    title: rejected ? "Cancelled in the wallet" : title,
    description: rejected ? undefined : e instanceof ProgramRefused ? `The program refused: ${err.message}` : err?.message,
    type: rejected ? undefined : "error",
  });
}