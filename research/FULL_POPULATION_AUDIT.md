# Full geographic population — verification report

Base package: Statistics Audited Edition. The new population option uses a distinct geographic scene and separate spatially informed results. The 20-household survey summary, survey replay arrays, prior geography, compact display and landscaping data were compared byte-for-byte against the audited base; all 16 checked input/replay files (including the seven legacy full-population depth replay files) are unchanged. The previous survey audit was rerun successfully: all 140 survey configurations regenerated at seed 2026; 35 legacy outcome rows agree with the event records.

## Full-population checks

| Check | Result |
|---|---|
| Household agents and residents | PASS: 2,416 and 9,630 |
| Household and resident totals in each purok | PASS: 570/2,256; 225/805; 550/2,114; 497/1,856; 574/2,599 |
| Unique modeled home sites within assigned indicative zone and land | PASS: 2,416/2,416 |
| Clearance from mapped water, roads, known buildings and protected sites | PASS: all 2,416 centers; 3.6 m clearance from modeled obstacle mask |
| Minimum modeled center spacing | PASS: 6.00 m |
| Assumed home access connectors | PASS against mapped water/building/protected barriers; median 31.9 m, maximum 445.6 m; not verified roads |
| Shared network routes | PASS: road portions of all anchor-to-shelter and anchor-to-pickup paths follow the imported OSM road polylines; explicit connector segments excluded from the road-only test |
| Hazard arrival arrays | PASS: all 2,416 home ranks, all shared pickup-to-shelter samples and a deterministic every-17th-home subset of independent/access route samples checked against the arrival formula |
| Seed-2026 full replay reproduction | PASS: 140/140 configurations, full event and trip records |
| Fleet seat capacities and trip sequencing | PASS: every trip, passenger-load sum and household assignment in all 140 full replays |
| Live state partitions | PASS: times 0, 50, 115, 140 and final arrival; all-safe totals 2,416 households / 9,630 residents |
| T50, T90 and T100 | PASS: arrival thresholds 1,208 / 2,175 / 2,416, compared to event records and summary CSV |
| Replication ranges | PASS: all 25-seed ranges independently regenerated for 140 configurations (3,500 full model runs) |
| Browser regression | PASS in software-rendered Chromium: full population, settings, four mechanisms, selected depths, live counts and exposure, focus, purok legend, full map extent, study map, scenario switch, 12,080 exported household-strategy records, survey and legacy switches; no JavaScript page errors |
| Manual blank-map button | Absent; automatic recovery and compatibility entry retained |

Browser file/URL navigation is restricted in the test environment; the browser regression injected the unchanged offline HTML/CSS/JS files into a local test page. WebGL was disabled for compatibility testing, so full-quality Windows GPU rendering, local-file navigation on the user's device and audio playback are not independently verified. Larger populations may run more slowly in software mode. Audit checks test internal consistency and reproducibility, not real-world evacuation safety, completeness of the geographic inventory, or prediction accuracy.

Audit data: `full_population_audit_results.csv` contains one row per tested configuration, `full_population_scenario_summary.csv` contains separate whole-population outcome metrics and ranges, and `full_population_placement.csv` contains modeled geographic locations and distances. See `FULL_POPULATION_METHODS.md` for assumptions, formulas, data provenance and reproducibility instructions.
