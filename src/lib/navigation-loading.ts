"use client";

type Pending = { id: number; from: string; destination: string; visible: boolean } | null;
export function navigationMessage(path: string) {
  if (path.startsWith("/faculty")) return "Loading Supervisor Reviews...";
  if (path === "/partners") return "Finding available rooms...";
  if (path.startsWith("/partners")) return "Loading Partner Rooms...";
  if (path.startsWith("/profile")) return "Loading your profile...";
  if (path.startsWith("/admin")) return "Loading administration...";
  return "Loading page...";
}
export function isPageNavigation(href: string, current: string) {
  const next = new URL(href, current);
  const previous = new URL(current);
  return next.origin === previous.origin && next.pathname !== previous.pathname;
}
export function createNavigationLoading() {
  let snapshot: Pending = null;
  let sequence = 0;
  let show: ReturnType<typeof setTimeout> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(listener => listener());
  const finish = (id?: number) => {
    if (!snapshot || id !== undefined && snapshot.id !== id) return;
    clearTimeout(show); clearTimeout(timeout); snapshot = null; emit();
  };
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => snapshot,
    begin(destination: string, from: string, interrupt = false) {
      if (snapshot && !interrupt) return false;
      clearTimeout(show); clearTimeout(timeout);
      const id = ++sequence;
      snapshot = { id, from, destination, visible: false }; emit();
      show = setTimeout(() => { if (snapshot?.id === id) { snapshot = { ...snapshot, visible: true }; emit(); } }, 150);
      timeout = setTimeout(() => finish(id), 30000);
      return true;
    },
    finish,
  };
}
export const navigationLoading = createNavigationLoading();
