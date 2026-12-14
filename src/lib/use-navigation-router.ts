"use client";

import { useMemo } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import { isPageNavigation, navigationLoading } from "@/lib/navigation-loading";

export function useRouter() {
  const router = useNextRouter();
  return useMemo(() => {
  const navigate = (href: string, action: () => void) => {
    const tracked = isPageNavigation(href, window.location.href);
    if (tracked && !navigationLoading.begin(new URL(href, window.location.href).pathname, window.location.pathname)) return;
    try { action(); } catch (error) { if (tracked) navigationLoading.finish(); throw error; }
  };
  return {
    ...router,
    push: (...args: Parameters<typeof router.push>) => navigate(args[0], () => router.push(...args)),
    replace: (...args: Parameters<typeof router.replace>) => navigate(args[0], () => router.replace(...args)),
    back: () => { if (navigationLoading.begin("", window.location.pathname)) { try { router.back(); } catch (error) { navigationLoading.finish(); throw error; } } },
    forward: () => { if (navigationLoading.begin("", window.location.pathname)) { try { router.forward(); } catch (error) { navigationLoading.finish(); throw error; } } },
  };
  }, [router]);
}
