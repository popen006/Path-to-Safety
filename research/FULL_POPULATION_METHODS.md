# Full barangay geographic evacuation model — separate population section

## Intended use and provenance

This is a population-wide **synthetic extrapolation** of the 20-household survey, not a survey of all 2,416 households, a census of addresses, or a validated prediction. It evaluates relative evacuation strategies under explicitly modeled flood and transportation assumptions. The 20-respondent survey section and its current statistical outputs remain unchanged. The legacy 2,416-household schematic model is retained as a separate comparison option, with its original uniform flood-delay model.

Inputs: the provided survey workbook `Survey_Tally_Path_to_Safety(1).xlsx` (anonymized profiles in `profiles.json`); original model's barangay totals in `model.py`; study-area and three public-shelter coordinates from `study-area.kml`; user-supplied OpenStreetMap XML `map.osm` and expanded `export.geojson` (merged into `merged-map.osm` and `dist/osm-data.js`); illustrative purok image and HazardHunterPH flood susceptibility screenshots preserved in `research/`. Map geometry is credited to OpenStreetMap contributors. The submitted purok image is indicative and is **not** an official georeferenced purok boundary map. Only the provided road/building/water geometry and shelter pins are spatial source data. The import is incomplete as a dwelling inventory; all 2,416 synthetic dwelling sites are separately modeled. No DEM, measured hydrograph, flood-depth GIS polygons, storm-surge records, or calibrated hydrodynamic model was used.

## Population and sampling

| Purok | Household agents | Residents |
|---|---:|---:|
| 1-A | 570 | 2,256 |
| 1-B | 225 | 805 |
| 2 | 550 | 2,114 |
| 3 | 497 | 1,856 |
| 4 | 574 | 2,599 |
| Total | 2,416 | 9,630 |

These are the totals already encoded in the original supplied simulator, not independently verified against an official census publication. `model.population(seed)` samples the 20 anonymized survey profiles with replacement; household sizes are adjusted within each purok to match the specified resident totals. Preparation/travel categories, decision delays, transportation preferences and assistance criteria follow the original model. Unknown duration bands are sampled from the observed non-missing bands. Each synthetic ID `FP-0001` through `FP-2416` represents one modeled household. The synthetic mode does not add 2,416 observed respondents or guarantee that each of the 20 actual respondents is represented once at their modeled survey-mode locations.

## Spatial placement and paths

`build_full_geography.py` reconstructs the connected road graph using shared OSM nodes, adding intermediate road anchors at up to 10 m spacing. Coordinates are in the same local projected approximation as the survey geographic model (one scene unit is 10 m; origin 122.995 E, 14.115 N; north is negative z). Imported geometry is unchanged and the full import extent can be viewed. Dwellings are assigned to a reproducible dry grid in each indicative purok, with a 6 m spacing and preferential weighting toward connected roads. They avoid mapped water, waterways, building footprints, roads, cemetery and shelter clearances. A small seaward part of the study polygon is excluded using the actual directed OSM coastline. Outside the study polygon, the incomplete imported coastline is displayed as a mapped line, not an inferred complete land/ocean mask. Synthetic building dimensions and terrain are illustrative. The dense Purok 2 placement is an imposed distribution; it is not evidence of actual housing density.

Placement uses fixed seed 482026, with 2,416 distinct centers and the original purok counts. A straight assumed access connector links each home to a connected road anchor. The selected connectors are screened against mapped water, buildings, cemetery and shelter barriers. A modeled common pickup point for each purok is the connected road anchor nearest its synthetic-house centroid. Dijkstra shortest paths on the imported road network connect household anchors to the three shelter pins and the pickup anchors. Actual road travel restrictions, slope, bridge conditions, traffic, right-of-way, connector availability, and interactions with other synthetic buildings are not surveyed. The long connectors (median 31.9 m; maximum 445.6 m) are assumptions, not verified paths. Shelter links from mapped roads to exact pins are also assumed. No geographic household distances are claimed to be observed. Independent agents use their main or school route; assisted agents use home-to-pickup paths and the common pickup-to-shelter vehicle route. The 20 survey-derived travel-time ranges are the timing calibration, not an inferred road speed distribution. For synthetic profiles selecting a school rather than the municipal center, the nearer of the two mapped school routes is used. Shelter capacity is unlimited in this model; eventual arrival is an assumption.

The full map renderer displays all 2,416 synthetic dwellings plus optional context from the 66 imported building ways and all 169 imported road ways. Original architectural forms and human/vehicle geometry are reused. Distant moving agents have simplified markers; close views render articulated people and detailed vehicles. A visible household agent represents a whole household, not each resident. Individual orange labels are limited to nearby dwellings to avoid thousands of overlapping labels; blue shelter labels, indicative colored purok sections, linked monitor, focus and zoom controls, audio and rain are retained. Decorative trees, flowers and utility posts are not measured geography and do not affect routes or results. The entire imported extent remains accessible with **Full map extent**, while **Overview** frames the study area.

## Spatial flood model and calibration

Four mechanisms and seven reference peak levels are selectable. The HazardHunterPH image and legend support predominant very high flood susceptibility in the visible San Roque study area. The optional hazard overlay illustrates the approximate study footprint, not classified raster cells. For coastal flooding the full model uses the mapped OSM coastline; for river flooding it uses the mapped named Daet River centerline. Rainfall uses the three assumed accumulation points of the earlier survey model; combined flooding uses the earliest arrival among the three mechanisms. These are hypothetical flood sources and no water flow is solved.

The original Q8 grouped calculation gives an estimated mean reported maximum depth of 0.724375 m (16 usable responses), rounded to reference peak 0.72 m. It excludes one no-flood-experience and three cannot-remember responses and assumes 1.75 m for the open-ended above-chest category. This is not a measured spatial mean. The reference peaks are 0, 0.15, 0.40, 0.72, 0.755, 1.255 and 1.75 m.

For point p, mechanism m and distance d(p,m) to the hypothesized source in scene units:

- `a(p,m) = 0.04 + 0.80 min(1, d(p,m)/D_m)`; `D_rain=90`, `D_river=D_coastal=205` scene units (assumed normalizers); combined `a=min(a_rain,a_river,a_coastal)`.
- `R=min(1, 0.45+0.55 H/0.72)`, where H is selected reference peak depth in metres.
- `P(t)=clamp((t-50)/90,0,1)` and `s=a/R`. If H=0 or s>=1, depth is zero. Otherwise `h(p,t)=H clamp((P(t)-s)/(1-s),0,1)(1-0.35a)`.
- Independent trip delay factor `1+0.35 max(h_home(t_depart), mean(h_route(t_depart)))/1.8`. Each independent home-to-destination route uses 16 equally spaced arc-length midpoint samples. This factor multiplies the sampled survey travel time. It is illustrative, not a validated speed–depth relation.
- Assisted fleet leg duration equals the median sampled assisted travel time within the served purok (all sampled travel times in that purok if none require the fleet), multiplied by `1+0.35 mean(h_pickup_route(t_leg_start))/1.8`. Sixteen equal-arc-length midpoint samples are taken on the shared pickup-to-shelter route. The original access-time draw (1–5 min), loading and unloading rules, vehicle capacities, event ordering and queue logic are retained. No hard closures or dynamic rerouting are introduced.

The live monitor counts wet homes and wet household routes even if those households have already evacuated. Wet routes are defined by any positive depth at sampled points, not by unique flooded roads or impassability. For assisted households the exposure indicator checks 16 access-route and 16 fleet-route samples; their CSV route-depth mean weights those two sets equally, not by travel distance. The full geographic mode's actual route distance to destination (including the assumed connectors) is exported separately from the main-center distance. Values in the `reported_*` fields are blank for synthetic households, because they have no individually interviewed distances or travel times. The selected scenario, reference peak, mechanism, model seed, placement seed, and population mode accompany export records.

## Scenarios and replications

The five original intervention definitions are retained: Current Situation, Earlier Warning, More Vehicles, Different Evacuation Decisions, Improved Assignment. The clock starts at the same modeled event start. Fleet capacity is 6 trucks (30 seats each) and 8 vans (14 seats each), except More Vehicles (8 trucks and 10 vans). Earlier Warning changes warning time from 30 to 0 min; decision intervention removes extra decision delay; Improved Assignment uses the original queue score to prioritize full loads, short cycles and aging waits. All modes retain deterministic seeds. Full geographic results comprise 4 mechanisms × 7 reference peaks × 5 strategies = 140 configurations, with paired seeds 2026–2050 (25 per configuration; 3,500 runs). Fixed placements are held constant across replications; variability ranges concern resampled behavior, not location or hazard uncertainty. The 20-household survey-mode summary remains a separate dataset. Do not pool the two populations or present synthetic results as field observations.

Outcome definitions: if s(1)...s(N) are ordered safe-arrival event times, `T50=s(ceil(.50N))`, `T90=s(ceil(.90N))`, `T100=s(N)`. In the full population, these are the 1,208th, 2,175th and 2,416th household arrivals. Resident safety is a separate count. Clearance ranges are minimum and maximum T100 across the 25 paired seeds, not confidence intervals. Comparative improvements are conditional on assumptions and require validation against actual event records and expert review.

## Reproducibility and audit

- `python build_full_geography.py` (NumPy, SciPy, Shapely): creates the modeled population coordinates, road anchors, sample ranks, and `research/full_population_placement.csv`.
- `python build_full_replays.py` (NumPy): regenerates the 140 seed-2026 replays, all 25-seed clearance ranges, and `research/full_population_scenario_summary.csv`.
- `python full_scene_visual.py`: regenerates visual-only landscaping and utility posts.
- `python research/full_population_audit.py --regenerate-ranges`: checks the population, geographic placement, route topology, sampled arrival ranks, event replay reproduction, vehicle capacities, trip sequencing, monitor partition, CSV and all replication ranges.
- `python research/test_full_population_ui.py`: browser regression test (Playwright + Chromium; paths may need adapting). It loads the actual packaged offline scripts into the test browser, because this test environment blocks direct file and URL navigation.

See `FULL_POPULATION_AUDIT.md`, `full_population_audit_results.csv`, `full_population_placement.csv` and `full_population_scenario_summary.csv`. Verification demonstrates computational consistency; it is not empirical model validation or confirmation of operational safety. Full GPU rendering, Windows local-file behavior and audio quality remain unverified. Geographic coverage, flood depths and route behavior are only as reliable as the provided data and stated modeling assumptions.
