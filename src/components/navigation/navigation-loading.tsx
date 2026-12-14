"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { navigationLoading, navigationMessage } from "@/lib/navigation-loading";

const serverSnapshot = () => null;

export function NavigationLoading({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const pending = useSyncExternalStore(navigationLoading.subscribe, navigationLoading.getSnapshot, serverSnapshot);
  const content = useRef<HTMLDivElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const latestPath = useRef(pathname);
  useEffect(() => { latestPath.current = pathname; }, [pathname]);

  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname === latestPath.current) {
        navigationLoading.finish();
        return;
      }
      navigationLoading.begin(window.location.pathname, latestPath.current, true);
    };
    const onPageShow = () => navigationLoading.finish();
    window.addEventListener("popstate", onPop);
    window.addEventListener("pageshow", onPageShow);
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("pageshow", onPageShow); navigationLoading.finish(); };
  }, []);

  useEffect(() => {
    if (!pending) return;
    let frame = 0;
    let committed = pathname !== pending.from;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (committed && !content.current?.querySelector("[data-navigation-pending]")) navigationLoading.finish(pending.id);
      });
    };
    // Read explicit loading markers only; notification/status messages are unrelated.
    const observer = new MutationObserver(check);
    if (content.current) observer.observe(content.current, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-navigation-pending"] });
    if (pathname === pending.destination && pathname !== pending.from) committed = true;
    check();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [pathname, pending]);

  useEffect(() => {
    if (!pending?.visible) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dismiss.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") navigationLoading.finish();
      if (event.key === "Tab") { event.preventDefault(); dismiss.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = overflow; window.removeEventListener("keydown", onKey); if (previousFocus?.isConnected) previousFocus.focus(); };
  }, [pending?.visible]);

  return <>
    <div ref={content} inert={pending?.visible || undefined}>{children}</div>
    {pending?.visible ? <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#191C21]/25 px-4 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-labelledby="navigation-loading-title" aria-describedby="navigation-loading-description" className="w-full max-w-sm rounded-2xl border border-[#E0E2E6] bg-white p-6 text-center shadow-xl">
        <span aria-hidden="true" className="mx-auto mb-4 block h-8 w-8 animate-spin rounded-full border-2 border-[#DCE0E6] border-t-[#2459A9] motion-reduce:animate-none" />
        <h2 id="navigation-loading-title" className="text-lg font-semibold text-[#191C21]">{navigationMessage(pending.destination || pathname)}</h2>
        <p id="navigation-loading-description" role="status" className="mt-2 text-sm text-[#5B6472]">Fetching the latest information. Please wait.</p>
        <button ref={dismiss} type="button" className="mt-4 rounded-lg px-3 py-2 text-sm text-[#485362] underline focus-visible:outline-2 focus-visible:outline-[#2459A9]" onClick={() => navigationLoading.finish()}>Dismiss loading indicator</button>
      </section>
    </div> : null}
  </>;
}


export function RoutePending() {
  const pathname = usePathname();
  useEffect(() => {
    if (!navigationLoading.getSnapshot()) navigationLoading.begin(pathname, "");
  }, [pathname]);
  return <p data-navigation-pending role="status" className="mx-auto max-w-5xl px-4 py-10 text-sm text-[#5B6472]">Loading page...</p>;
}
