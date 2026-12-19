import verifiedInitials from "@/lib/cse-faculty-initials.json";
import type { FacultyWithReviews } from "@/lib/data/faculty";

// Browsing order, not an official BRACU employment/seniority policy. Preserve source labels on cards.
export const DESIGNATION_ORDER = [
  "Professor", "Associate Professor", "Assistant Professor", "Senior Lecturer",
  "C. Senior Lecturer", "Lecturer", "C. Lecturer", "Adjunct Lecturer",
  "C. Senior Lecturer - Adjunct", "C. Lecturer - Adjunct", "Research Assistant",
] as const;
export const UNVERIFIED_DESIGNATION = "Other / designation unverified";
const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

export function designationGroup(designation?: string | null) {
  const title = normalize(designation ?? "").replace(/[–—]/g, "-");
  const academic = title.split(/\s+(?:&|and)\s+(?=chairperson\b|dean\b)/)[0];
  // Additional verified university-directory variants share their primary professor rank.
  const primary = academic === "distinguished professor" || academic === "professor - adjunct" ? "professor" : academic;
  const rank = DESIGNATION_ORDER.findIndex(label => normalize(label) === primary);
  return { rank: rank < 0 ? DESIGNATION_ORDER.length : rank, label: rank < 0 ? UNVERIFIED_DESIGNATION : DESIGNATION_ORDER[rank], verified: rank >= 0 };
}

// App values remain unchanged; ARC, PHR and SoP are official aliases, not replacement database codes.
export const DIRECTORY_DEPARTMENTS = [
  { value: "CSE", label: "Department of Computer Science and Engineering (CSE)", aliases: ["Computer Science & Engineering"], source: "https://cse.bracu.ac.bd/thesis/supervising/list" },
  { value: "CS", label: "Computer Science (CS program)", aliases: [], source: "https://www.bracu.ac.bd/avilable-program/bachelor-science-computer-science-cs" },
  { value: "EEE", label: "Department of Electrical and Electronic Engineering (EEE)", aliases: ["Electrical & Electronic Engineering"], source: "https://www.bracu.ac.bd/avilable-program/bachelor-science-electrical-and-electronic-engineering-eee" },
  { value: "ESS", label: "Department of Economics and Social Sciences (ESS)", aliases: [], source: "https://www.bracu.ac.bd/departments/department-economics-and-social-sciences" },
  { value: "ARCH", label: "Department of Architecture (ARC)", aliases: ["Architecture"], source: "https://www.bracu.ac.bd/avilable-program/bachelor-architecture-arc" },
  { value: "PHARMACY", label: "School of Pharmacy (SoP / PHR)", aliases: ["Pharmacy", "Bachelor of Pharmacy"], source: "https://www.bracu.ac.bd/avilable-program/bachelor-pharmacy-hons-phr" },
  { value: "BBS", label: "BRAC Business School (BBS)", aliases: [], source: "https://www.bracu.ac.bd/academics/schools-and-departments/brac-business-school" },
];
export function departmentLabel(value: string) {
  return DIRECTORY_DEPARTMENTS.find(option => option.value === value)?.label ?? `${value || "Department not provided"} (name unverified)`;
}
// Only exact CSE identities from official profile evidence are supplemented locally.
// Existing public initials remain available when no verified mapping exists.
const initialsByName = new Map(verifiedInitials.map(item => [normalize(item.name), item.initials]));
export function facultyInitials(faculty: Pick<FacultyWithReviews, "name" | "department" | "initials">) {
  return (faculty.department === "CSE" ? initialsByName.get(normalize(faculty.name)) : undefined) ?? faculty.initials;
}
const compactInitials = (value: string) => value.replace(/[^a-z0-9]/gi, "").toLowerCase();
export function filterFacultyDirectory(faculty: readonly FacultyWithReviews[], query = "", departments: readonly string[] = [], sort: "designation" | "alphabetical" = "designation", rankings: readonly string[] = []) {
  const tokens = normalize(query).split(" ").filter(Boolean);
  const initialsQuery = compactInitials(query);
  const unique = [...new Map(faculty.map(item => [item.id, item])).values()];
  return unique.filter(item => {
    const department = DIRECTORY_DEPARTMENTS.find(option => option.value === item.department);
    const text = normalize([item.name, facultyInitials(item) ?? "", item.department, department?.label ?? "", ...(department?.aliases ?? []), item.summary_note ?? "", item.official_profile?.designation ?? ""].join(" "));
    return (!departments.length || departments.includes(item.department)) && (!rankings.length || rankings.includes(designationGroup(item.official_profile?.designation).label)) && (tokens.every(token => text.includes(token)) || (initialsQuery.length >= 2 && compactInitials(facultyInitials(item) ?? "").includes(initialsQuery)));
  }).sort((a, b) => (sort === "designation" ? designationGroup(a.official_profile?.designation).rank - designationGroup(b.official_profile?.designation).rank : 0) || a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}
export function departmentOptions(faculty: readonly FacultyWithReviews[], query = "") {
  const matches = filterFacultyDirectory(faculty, query);
  const values = new Set([...DIRECTORY_DEPARTMENTS.map(option => option.value), ...faculty.map(item => item.department)]);
  return [...values].map(value => ({ value, label: departmentLabel(value), count: matches.filter(item => item.department === value).length }));
}
