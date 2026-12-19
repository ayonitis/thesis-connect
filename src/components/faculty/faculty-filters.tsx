"use client";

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
  return (
    <details className="group relative min-w-0 self-end text-sm">
      <summary className="flex h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-[#E0E2E6] bg-white px-4 font-medium [&::-webkit-details-marker]:hidden text-[#2F3A4A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2459A9]">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4 shrink-0"><path d="M4 7h16M7 12h10M10 17h4" strokeLinecap="round" /></svg>
        Filter {selected.length > 0 ? <span className="font-normal text-[#5B6472]">({selected.length})</span> : null}
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="ml-auto h-4 w-4 shrink-0"><path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <div className="absolute left-0 z-20 mt-2 max-h-[65vh] w-[min(24rem,calc(100vw-3rem))] overflow-y-auto rounded-xl border border-[#E0E2E6] bg-white p-3 shadow-lg">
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
