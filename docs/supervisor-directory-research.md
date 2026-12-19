# Supervisor directory research and ranking

Research was completed before implementation using the official CSE supervisor directory, CSE Faculty & Staff listing, linked BRACU faculty profile and official school/program pages. No live application/database inventory was queried.

## Evidence and scope

- Primary: https://cse.bracu.ac.bd/thesis/supervising/list (read through the final Research Assistant entries). Current labels include Professor, Associate Professor, Associate Professor & Chairperson, Assistant Professor, Senior Lecturer, Lecturer, Adjunct Lecturer, C. Senior Lecturer - Adjunct, C. Lecturer - Adjunct and Research Assistant. Preserve all original strings.
- Local historical reference JSON additionally retains C. Senior Lecturer and C. Lecturer. These older labels remain supported; current listing uses adjunct-qualified variants. The meaning of C. was not independently verified and is not expanded.
- https://cse.bracu.ac.bd/faculty_list additionally lists Professor - Adjunct. https://www.bracu.ac.bd/about/people/sadia-hamid-kazi-phd verifies Associate Professor and Chairperson. https://www.bracu.ac.bd/faculty-directory includes Distinguished Professor and Professor and Dean, School of Data & Computational Sciences. These map to their primary academic rank without rewriting labels or stored records.
- Direct linked CSE profiles could not be fetched by the web tool; a direct HTTPS fetch also reported an expired certificate. Certificate verification was not bypassed. Main university pages provided corroboration.

## Browsing order

Professor (including verified Distinguished/Adjunct Professor variants), Associate Professor, Assistant Professor, Senior Lecturer, C. Senior Lecturer, Lecturer, C. Lecturer, Adjunct Lecturer, C. Senior Lecturer - Adjunct, C. Lecturer - Adjunct, Research Assistant, then Other / designation unverified. Administrative Chairperson/Dean suffixes do not promote academic rank. This follows the requested product hierarchy; no official policy establishing relative seniority of contractual/adjunct appointments was found. Research Assistant is kept visible as a non-faculty research role. Unknown positions are never guessed into a rank.

## Existing application departments and verified aliases

- CSE: Department of Computer Science and Engineering, primary source above.
- CS: Computer Science program within CSE, not a distinct verified department: https://www.bracu.ac.bd/avilable-program/bachelor-science-computer-science-cs
- EEE: Department of Electrical and Electronic Engineering: https://www.bracu.ac.bd/avilable-program/bachelor-science-electrical-and-electronic-engineering-eee
- ESS: Department of Economics and Social Sciences: https://www.bracu.ac.bd/departments/department-economics-and-social-sciences
- ARCH: existing app code; official Architecture/program alias is ARC: https://www.bracu.ac.bd/avilable-program/bachelor-architecture-arc
- PHARMACY: existing app code; School of Pharmacy (SoP), Bachelor of Pharmacy (PHR): https://www.bracu.ac.bd/avilable-program/bachelor-pharmacy-hons-phr
- BBS: BRAC Business School: https://www.bracu.ac.bd/academics/schools-and-departments/brac-business-school

ARCH and PHARMACY are preserved as internal keys, not claimed official initials. Verified individual banner initials are supplemented from the structured local mapping in `src/lib/cse-faculty-initials.json`; existing public initials remain the fallback. None are generated from names. See `supervisor-initials-research.md` for per-supervisor evidence and limitations. The Filter dropdown currently enables CSE only. All other configured or runtime departments remain visible, disabled and labelled `(Work in Progress)`; their data and aliases remain searchable. Availability counts come from returned application data, not assumptions about hosted records.

## Data and privacy

Directory metadata is selected from the already-projected faculty_public. No private email table, database change or new metadata scraping is introduced. Original reviews, version-specific summaries, profile routes, authentication and review access checks remain intact. Public official_profile currently projects enriched CSE metadata only; missing designations in other departments are expected and stay visible. Search/filter/sort operate on returned copies and deduplicate by ID only, never by name.
