# Heuristic Scenery Sorting Engine

The heuristic sorter is a deterministic rule-based sorting engine for X-Plane 12 scenery. It replaces legacy, first-match decision trees with a multi-pass scoring and healing pipeline.

Originally developed for **X-Addon-Oxide**, this engine has been surgically ported to X-Dispatch to provide professional-grade `scenery_packs.ini` management.

**Ported from X-Addon-Oxide sorter schema v17.** The constant `HEURISTIC_SORTER_SCHEMA_VERSION` in [heuristicEngine.ts](heuristicEngine.ts) mirrors upstream's `CURRENT_SCHEMA_VERSION`. Bump both together whenever rule scores or keywords change so drift is obvious. Notable v17 change: `Birds` score moved from 34 → 19 so that generic exclusion-zone rules cannot wipe out bird packs.

## 🧠 The "Brain" (Heuristics)

The engine uses 21 distinct heuristic rules to classify folders based on their nomenclature and internal structure.

### 1. Key Sorting Categories

- **Airports (Score 10)**: Custom airports and Orbx-style library-dependent scenery.
- **Museums/Landmarks (Score 14/16)**: City enhancements and VFR structures.
- **Regional Overlays (Score 18/20)**: SimHeaven / X-World and regional fluff.
- **Libraries (Score 35)**: SAM, OpenSceneryX, and asset providers.
- **OrthoBase (Score 58/95)**: AutoOrtho, Ortho4XP tiles, and map enhancements.
- **Mesh/Terrain (Score 60)**: Foundation layers and global mesh enhancements.

### 2. Predictive Context & Structural Healing

Classification doesn't just rely on folder names. The engine analyzes the folder's contents:

- **`hasAptDat`**: Confirmed airport definition (anchors core airport status).
- **`hasDsf`**: Confirmed terrain data (mesh detection).
- **`objectCount` / `facadeCount`**: Differentiates between a landmark/vfr city and a base mesh even when names are vague.
- **`regionFocus`**: Biases scores to prioritize specific world regions.

### 3. Special Logic Cases

- **SimHeaven Continental Rules**: Automatically detects and groups Europe, America, Asia, etc.
- **Orbx Sequence Harmony**: Maintains the `Orbx A/B/C/D/E` hierarchy for TrueEarth and custom assets.
- **Companion Packs**: Detects "mesh" companions of specific airports and pins them appropriately.

## 🚀 The Multi-Pass Sorter

The sorter ([heuristicSorter.ts](heuristicSorter.ts)) performs a stable, multi-tier sort that ensures no folder is left out of place.

### The 5 Tiers of Sorting "Physics"

1. **Predictive Score (Ascending)**: The primary ordering (lower score = higher in INI).
2. **Canonical Section Heading**: Prevents "INI fragmentation" by grouping related rule matches (e.g., all "Airport Overlays" stay together even if their raw scores vary slightly).
3. **SimHeaven Layer Ordering**: Logic-aware ordering for 1-vfr, 2-regions, 3-detail, 4-extra, etc.
4. **Numbered Overlay Parts**: Correctly orders `Part 1_a` before `Part 2_b` in large multi-folder scenery.
5. **Stable Index Preservation**: For files that are truly identical in priority, it preserves their original relative order.

## 🛠️ Integration with X-Dispatch

- **Core Module**: [heuristicEngine.ts](heuristicEngine.ts) contains the rules and prediction logic.
- **Sorter Module**: [heuristicSorter.ts](heuristicSorter.ts) executes the multi-pass pipeline.
- **Adapter**: [classifier.ts](classifier.ts) maps the heuristic sorter's granular categories back to X-Dispatch's legacy `SceneryPriority` enum for UI compatibility.
- **Data Model**: `SceneryEntry` has been enriched with `heuristicScore`, `heuristicCategory`, and `heuristicRule` metadata.

---

> [!TIP]
> This engine is designed to be 100% deterministic and logic-pure, running natively in TypeScript without the overhead of WASM or native bridges.
