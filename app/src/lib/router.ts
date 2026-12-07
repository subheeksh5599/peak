import { useEffect, useSyncExternalStore } from "react";

// A ~25-line hash router: /app/#/markets, /app/#/market/730, ...
function read() {
  const h = window.location.hash.replace(/^#/, "") || "/";
  return h.startsWith("/") ? h : `/${h}`;
}
function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}
export function useRoute() {
  return useSyncExternalStore(subscribe, read, () => "/");
}
export function go(path: string) {
  window.location.hash = path;
}
/** Matches "/market/:appId" against the current path. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split("/");
  const b = path.split("?")[0].split("/");
  if (a.length !== b.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) out[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return out;
}
export function useScrollTop(path: string) {
  useEffect(() => window.scrollTo(0, 0), [path]);
}
