"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ClipboardCheck,
  Files,
  GitCompareArrows,
  Leaf,
  ListOrdered,
  Search,
  Table2,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { API_URL } from "@/lib/config";
import { useApi, type Match } from "@/lib/api";
import { ModeToggle } from "@/components/mode-toggle";

type Item = { href: string; label: string; Icon: LucideIcon; count?: boolean; step?: number };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Map your rulebooks",
    items: [
      { href: "/#choose", label: "Choose rulebooks", Icon: Files, step: 1 },
      { href: "/rules", label: "Rules", Icon: Table2, step: 2 },
      { href: "/matches", label: "Matches", Icon: GitCompareArrows, step: 3 },
      { href: "/review", label: "Review queue", Icon: UserRound, count: true, step: 4 },
    ],
  },
  {
    title: "Compare",
    items: [
      { href: "/ladder", label: "Strictness ladder", Icon: ListOrdered },
      { href: "/expansion", label: "What's new if I expand", Icon: ArrowUpRight },
    ],
  },
  {
    title: "For companies",
    items: [
      { href: "/greennest", label: "GreenNest example", Icon: Leaf },
      { href: "/self-check", label: "PDPA self-check", Icon: ClipboardCheck },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.items);

export function Nav() {
  const apiUp = useApiUp();
  return (
    <>
      {/* large screens: sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r bg-canvas lg:flex">
        <Link href="/" className="flex items-center gap-2 px-5 pt-5 pb-4">
          <Mark />
          <span className="font-heading text-xl font-semibold">CrossMap</span>
        </Link>
        <div className="px-3 pb-3">
          <RuleSearch />
        </div>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
          <Suspense fallback={<SideLinks path="" />}>
            <ActiveSideLinks />
          </Suspense>
        </nav>
        <div className="flex items-center justify-between gap-2 border-t px-4 py-3">
          <ApiLight up={apiUp} />
          <ModeToggle />
        </div>
      </aside>

      {/* small screens: top bar */}
      <header className="sticky top-0 z-40 border-b bg-canvas/95 backdrop-blur-sm lg:hidden">
        <div className="flex items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-2 py-3">
            <Mark />
            <span className="font-heading text-lg font-semibold">CrossMap</span>
          </Link>
          <nav className="flex flex-1 gap-4 overflow-x-auto text-sm">
            <Suspense fallback={<TopLinks path="" />}>
              <ActiveTopLinks />
            </Suspense>
          </nav>
          <ModeToggle />
        </div>
      </header>

      {apiUp === false && <ApiDownBar />}
      {apiUp === "waking" && <ApiWakingBar />}
    </>
  );
}

/** Two overlapping squares: two rulebooks, one map. */
function Mark() {
  return (
    <svg viewBox="0 0 20 20" className="size-4 text-primary" aria-hidden>
      <rect x="1.5" y="1.5" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x="7.5" y="7.5" width="11" height="11" fill="currentColor" opacity="0.85" />
    </svg>
  );
}

const isOn = (href: string, path: string) => {
  const h = href.split("#")[0];
  return h === "/" ? path === "/" : path.startsWith(h);
};

function ActiveSideLinks() {
  return <SideLinks path={usePathname()} />;
}

function SideLinks({ path }: { path: string }) {
  // Matches still waiting for a person: small response, shared cache, refreshed after each review.
  const pending = useApi<Match[]>("/matches?needs_human=true&status=pending");
  return (
    <>
      {GROUPS.map((g) => (
        <div key={g.title}>
          <div className="eyebrow mb-1.5 px-2.5 text-[10px]">{g.title}</div>
          <ul className="space-y-0.5">
            {g.items.map(({ href, label, Icon, count, step }) => {
              const on = isOn(href, path);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm text-fg-muted transition-colors duration-150 hover:bg-sunken hover:text-fg",
                      on && "bg-selected font-medium text-fg",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-primary transition-transform duration-200",
                        on ? "scale-y-100" : "scale-y-0",
                      )}
                    />
                    <Icon className={cn("size-4 shrink-0", on ? "text-primary" : "text-fg-muted group-hover:text-fg")} />
                    <span className="flex-1 truncate">
                      {step && <span className="mr-1.5 font-mono text-[11px] text-fg-muted">{step}</span>}
                      {label}
                    </span>
                    {count && pending.data && pending.data.length > 0 && (
                      <span className="rounded-sm bg-caution-soft px-1.5 font-mono text-[11px] text-caution-fg tabular-nums">
                        {pending.data.length}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

function ActiveTopLinks() {
  return <TopLinks path={usePathname()} />;
}

function TopLinks({ path }: { path: string }) {
  return (
    <>
      {ALL.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            "py-3.5 whitespace-nowrap text-fg-muted transition-colors hover:text-fg",
            isOn(href, path) && "text-fg underline decoration-primary decoration-2 underline-offset-[14px]",
          )}
        >
          {label}
        </Link>
      ))}
    </>
  );
}

/** Search box: jumps to the Rules table filtered by the words typed. Press "/" anywhere to focus it. */
function RuleSearch() {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) router.push(`/rules?q=${encodeURIComponent(q.trim())}`);
      }}
      className="flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-2.5 transition-colors focus-within:border-focus focus-within:ring-3 focus-within:ring-focus/25"
    >
      <Search className="size-3.5 shrink-0 text-fg-muted" aria-hidden />
      <input
        ref={ref}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search rules…"
        aria-label="Search rules"
        className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted"
      />
      <kbd className="rounded-sm border px-1 font-mono text-[10px] text-fg-muted">/</kbd>
    </form>
  );
}

/** Is the API answering? Checked when the browser is idle, then every 30 s. undefined = not checked yet. */
/**
 * Is the API answering? undefined = not checked yet, "waking" = not answering yet but within the minute the
 * free server needs to wake up, then true / false. Checks every 5 s while waking, every 30 s otherwise.
 */
type ApiState = boolean | "waking" | undefined;
const WAKE_GRACE_MS = 75_000;

function useApiUp(): ApiState {
  const [up, setUp] = useState<ApiState>();
  useEffect(() => {
    let alive = true;
    let failingSince: number | null = null;
    let timer: number | undefined;
    const check = async () => {
      let ok = false;
      try {
        ok = (await fetch(API_URL + "/health", { cache: "no-store" })).ok;
      } catch {}
      if (!alive) return;
      if (ok) failingSince = null;
      else failingSince ??= Date.now();
      const waking = !ok && Date.now() - (failingSince ?? 0) < WAKE_GRACE_MS;
      setUp(ok ? true : waking ? "waking" : false);
      timer = window.setTimeout(check, waking ? 5000 : 30_000);
    };
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 2000));
    const cancelIdle = window.cancelIdleCallback ?? window.clearTimeout;
    const first = idle(() => check());
    return () => {
      alive = false;
      cancelIdle(first);
      clearTimeout(timer);
    };
  }, []);
  return up;
}

function ApiLight({ up }: { up: ApiState }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-fg-muted" title={API_URL}>
      <span
        className={cn(
          "size-1.5 rounded-full transition-colors",
          up === undefined ? "bg-line-strong" : up === "waking" ? "animate-pulse bg-caution" : up ? "bg-positive" : "bg-critical",
        )}
      />
      {up === undefined ? "Checking live data" : up === "waking" ? "Waking up live data" : up ? "Live data connected" : "Live data offline"}
    </span>
  );
}

/** The free server is starting: say why the data is slow, so nobody thinks the site is broken. */
function ApiWakingBar() {
  return (
    <div className="animate-open sticky top-0 z-30 border-b border-info-line bg-info-soft px-6 py-2 text-center text-xs text-info-fg lg:ml-60">
      Waking up the live data server. It sleeps when nobody is using it, so the first visit takes up to a minute. The
      pages fill in by themselves.
    </div>
  );
}

/** Written for visitors. The team sees the API address on hover, and in the browser console. */
function ApiDownBar() {
  return (
    <div
      title={`API: ${API_URL} (if the backend restarted, update NEXT_PUBLIC_API_URL and redeploy)`}
      className="animate-open sticky top-0 z-30 border-b border-caution-line bg-caution-soft px-6 py-2 text-center text-xs text-caution-fg lg:ml-60"
    >
      Live data is offline for the moment. The home page shows a saved copy of the results; the other pages will fill in
      when the CrossMap API is back.
    </div>
  );
}
