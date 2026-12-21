"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type FacultyFiltersProps = {
  options: Array<{ value: string; label: string; count: number }>;
  selected: string[];
  rankings: string[];
  selectedRankings: string[];
  onRankingsChange: (values: string[]) => void;
  onChange: (selected: string[]) => void;
};

export function FacultyFilters({ options, selected, onChange, rankings, selectedRankings, onRankingsChange }: FacultyFiltersProps) {
  const [open, setOpen] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const panelId = useId();

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 767px)");
    const closeAtBreakpoint = () => setOpen(false);
    mobile.addEventListener("change", closeAtBreakpoint);
    return () => mobile.removeEventListener("change", closeAtBreakpoint);
  }, []);

  useEffect(() => {
    if (!open) return;
    const mobile = window.matchMedia("(max-width: 767px)");
    const outside = (event: PointerEvent) => {
      if (mobile.matches && event.target instanceof Node && !detailsRef.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (mobile.matches && event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        summaryRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <details ref={detailsRef} open={open} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }} className="group fixed right-0 top-1/2 z-40 -translate-y-1/2 min-w-0 self-end text-sm md:relative md:right-auto md:top-auto md:z-auto md:translate-y-0">
      <summary ref={summaryRef} aria-expanded={open} aria-controls={panelId} className="flex h-[88px] w-10 flex-col justify-center md:h-11 md:w-auto md:flex-row cursor-pointer list-none items-center gap-2 rounded-l-xl border border-[#E0E2E6] bg-white px-1 shadow-sm md:shadow-none md:rounded-xl md:px-4 font-medium [&::-webkit-details-marker]:hidden text-[#2F3A4A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2459A9]">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4 shrink-0"><path d="M4 7h16M7 12h10M10 17h4" strokeLinecap="round" /></svg>
        Filter {selected.length + selectedRankings.length > 0 ? <span className="font-normal text-[#5B6472]"><span className="md:hidden">({selected.length + selectedRankings.length})</span><span className="hidden md:inline">({selected.length})</span></span> : null}
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="ml-auto hidden h-4 w-4 shrink-0 md:block"><path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <div id={panelId} role="region" aria-label="Supervisor filters" className="absolute right-12 top-1/2 z-20 max-h-[min(26rem,60dvh)] w-[min(18rem,calc(100vw-5rem))] -translate-y-1/2 touch-pan-y overflow-y-auto overscroll-contain md:left-0 md:right-auto md:top-full md:mt-2 md:max-h-[65vh] md:w-[min(24rem,calc(100vw-3rem))] md:translate-y-0 rounded-xl border border-[#E0E2E6] bg-white p-3 shadow-lg">
        <fieldset className="space-y-1">
          <legend className="mb-2 px-2 font-medium text-[#2F3A4A]">Faculties and departments</legend>
          {options.map(option => {
            const available = option.value === "CSE";
            return (
              <div key={option.value}>
              <label className={`flex items-start gap-2 rounded-lg p-2 ${available ? "cursor-pointer text-[#394253] hover:bg-[#F7F8FA]" : "cursor-not-allowed bg-[#F7F8FA] text-[#767E8B]"}`}>
                <input
                  type="checkbox" name="department" value={option.value}
                  disabled={!available}
                  checked={selected.includes(option.value)}
                  onChange={event => {
                    if (!available) return;
                    onChange(event.target.checked ? [...new Set([...selected, option.value])] : selected.filter(value => value !== option.value));
                  }}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#2459A9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2459A9]"
                />
                <span className="min-w-0 flex-1 break-words">{option.label}{!available ? " (Work in Progress)" : ""}</span>
                <span className="shrink-0">{option.count}<span className="sr-only"> supervisors</span></span>
              </label>
              {available && selected.includes("CSE") ? (
                <details className="ml-6 rounded-lg border border-[#E0E2E6] bg-white">
                  <summary className="cursor-pointer px-3 py-2 font-medium text-[#2F3A4A] focus-visible:outline-2 focus-visible:outline-[#2459A9]">Filter by ranking{selectedRankings.length > 0 ? ` (${selectedRankings.length})` : ""}</summary>
                  <fieldset className="space-y-1 px-2 pb-2">
                    <legend className="sr-only">Academic rankings</legend>
                    {rankings.map(ranking => (
                      <label key={ranking} className="flex cursor-pointer items-start gap-2 rounded-lg p-2 text-[#394253] hover:bg-[#F7F8FA]">
                        <input type="checkbox" name="ranking" value={ranking} checked={selectedRankings.includes(ranking)} onChange={event => onRankingsChange(event.target.checked ? [...new Set([...selectedRankings, ranking])] : selectedRankings.filter(value => value !== ranking))} className="mt-1 h-4 w-4 shrink-0 accent-[#2459A9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2459A9]" />
                        <span>{ranking}</span>
                      </label>
                    ))}
                  </fieldset>
                </details>
              ) : null}
              </div>
            );
          })}
        </fieldset>
        <Button type="button" variant="ghost" className="mt-3" disabled={selected.length === 0 && selectedRankings.length === 0} onClick={() => { onChange([]); onRankingsChange([]); }}>Clear all filters</Button>
      </div>
    </details>
  );
}
