"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { isPageNavigation, navigationLoading } from "@/lib/navigation-loading";

export default function NavigationLink({ onNavigate, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props} onNavigate={event => {
    let cancelled = false;
    onNavigate?.({ preventDefault() { cancelled = true; event.preventDefault(); } });
    if (cancelled) return;
    const href = typeof props.href === "string" ? props.href : props.href.pathname;
    if (href && isPageNavigation(href, window.location.href)) {
      const destination = new URL(href, window.location.href).pathname;
      if (!navigationLoading.begin(destination, window.location.pathname)) event.preventDefault();
    }
  }} />;
}
