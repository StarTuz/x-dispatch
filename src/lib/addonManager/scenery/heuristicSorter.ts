/**
 * Heuristic Scenery Sorter — TypeScript Port
 *
 * Ported from X-Addon-Oxide's sorter.rs (Rust).
 * Source: CURRENT_SCHEMA_VERSION = 17 (see upstream lib.rs / HEURISTIC_SORTER_SCHEMA_VERSION).
 *
 * Implements multi-pass sorting with:
 *   1. Primary: heuristic score ascending (lower = higher in INI)
 *   2. Secondary: Canonical section grouping (prevents fragmentation)
 *   3. Tertiary: SimHeaven continent + layer ordering
 *   4. Quaternary: Numbered overlay family ordering
 *   5. Stable: Original index preservation for true ties
 */
import type { SceneryEntry } from '../core/types';
import {
  type HeuristicCategory,
  HeuristicSorterModel,
  PINNED_RULE_NAME,
  type PredictContext,
  type PredictResult,
  canonicalSectionName,
} from './heuristicEngine';

// ---------------------------------------------------------------------------
// Enriched entry used during sorting
// ---------------------------------------------------------------------------

export interface ScoredEntry {
  entry: SceneryEntry;
  index: number;
  score: number;
  category: HeuristicCategory;
  rule: string;
}

// ---------------------------------------------------------------------------
// Main sort function — replaces X-Dispatch's naive sort()
// ---------------------------------------------------------------------------

/**
 * Sort scenery entries using the full heuristic sorting pipeline.
 *
 * This transforms X-Dispatch's existing SceneryEntry[] (with folder scan data)
 * into a correctly-ordered array using the same multi-pass algorithm as Oxide.
 */
export function sortWithHeuristicSorter(
  entries: SceneryEntry[],
  model?: HeuristicSorterModel
): SceneryEntry[] {
  const heuristicSorter = model ?? new HeuristicSorterModel();

  // Score every entry
  const scored: ScoredEntry[] = entries.map((entry, idx) => {
    // *GLOBAL_AIRPORTS* keeps its special position
    if (entry.isGlobalAirports) {
      return {
        entry,
        index: idx,
        score: 13,
        category: 'GlobalAirport' as HeuristicCategory,
        rule: 'Global Airports',
      };
    }

    // Build PredictContext from X-Dispatch's SceneryClassification
    const context: PredictContext = {
      hasAirports: entry.classification.hasAptDat,
      hasTiles: entry.classification.hasDsf,
      objectCount: 0,
      facadeCount: 0,
      hasAirportProperties: false,
    };

    const result: PredictResult = heuristicSorter.predictWithRuleName(entry.folderName, context);

    return {
      entry,
      index: idx,
      score: result.score,
      category: result.category,
      rule: result.rule,
    };
  });

  // Multi-pass sort
  scored.sort((a, b) => {
    // Primary: by heuristic score (ascending = higher priority first)
    if (a.score !== b.score) {
      return a.score - b.score;
    }

    // Pinned packs keep exact position
    if (a.rule === PINNED_RULE_NAME || b.rule === PINNED_RULE_NAME) {
      return 0;
    }

    // Secondary: group by canonical section name
    const sectionA = canonicalSectionName(a.rule);
    const sectionB = canonicalSectionName(b.rule);

    if (sectionA !== sectionB) {
      return sectionA < sectionB ? -1 : 1;
    }

    // Tertiary: SimHeaven continent + layer ordering
    const shA = extractSimHeavenInfo(a.entry.folderName);
    const shB = extractSimHeavenInfo(b.entry.folderName);

    if (shA && shB) {
      if (shA.continent !== shB.continent) {
        return shA.continent < shB.continent ? -1 : 1;
      }
      if (shA.layer !== shB.layer) {
        return shA.layer - shB.layer;
      }
    } else if (shA) {
      return -1; // SimHeaven packs sort before non-SimHeaven in same section
    } else if (shB) {
      return 1;
    }

    // Quaternary: numbered overlay family ordering
    if (sectionA === 'Airport Overlays' && sectionB === 'Airport Overlays') {
      const keyA = overlayOrderKey(a.entry.folderName);
      const keyB = overlayOrderKey(b.entry.folderName);
      const cmp = compareOverlayKeys(keyA, keyB);
      if (cmp !== 0) return cmp;
    }

    // Stable: preserve original order for true ties
    return a.index - b.index;
  });

  // Return sorted entries with updated metadata
  return scored.map((s) => ({
    ...s.entry,
    heuristicScore: s.score,
    heuristicCategory: s.category,
    heuristicRule: s.rule,
  }));
}

// ---------------------------------------------------------------------------
// SimHeaven layer extraction — exact port from Rust
// ---------------------------------------------------------------------------

interface SimHeavenInfo {
  continent: string;
  layer: number;
}

function extractSimHeavenInfo(name: string): SimHeavenInfo | null {
  const lower = name.toLowerCase();
  if (!lower.includes('x-world') && !lower.includes('simheaven')) {
    return null;
  }

  let continent: string;
  if (lower.includes('america')) {
    continent = 'america';
  } else if (lower.includes('europe')) {
    continent = 'europe';
  } else if (lower.includes('australia') || lower.includes('oceania')) {
    continent = 'australia';
  } else if (lower.includes('africa')) {
    continent = 'africa';
  } else if (lower.includes('asia')) {
    continent = 'asia';
  } else if (lower.includes('antarctica')) {
    continent = 'antarctica';
  } else {
    continent = 'z_other';
  }

  let layer: number;
  if (lower.includes('-1-') || lower.includes('1-vfr')) {
    layer = 1.0;
  } else if (lower.includes('-2-') || lower.includes('2-region')) {
    layer = 2.0;
  } else if (lower.includes('-3-') || lower.includes('3-detail')) {
    layer = 3.0;
  } else if (lower.includes('-4-') || lower.includes('4-extra')) {
    layer = 4.0;
  } else if (lower.includes('-5-') || lower.includes('5-footprint')) {
    layer = 5.0;
  } else if (lower.includes('-6-') || lower.includes('6-scenery')) {
    layer = 6.0;
  } else if (lower.includes('vegetation_library')) {
    layer = 6.5;
  } else if (lower.includes('-7-') || lower.includes('7-forest')) {
    layer = 7.0;
  } else if (lower.includes('-8-') || lower.includes('8-network')) {
    layer = 8.0;
  } else {
    layer = 9.0;
  }

  return { continent, layer };
}

// ---------------------------------------------------------------------------
// Numbered overlay family ordering — exact port from Rust
// ---------------------------------------------------------------------------

interface OverlayFamily {
  family: string;
  part: number;
}

function extractNumberedOverlayFamily(name: string): OverlayFamily | null {
  const lower = name.toLowerCase();
  if (!lower.includes('overlay')) {
    return null;
  }

  for (let i = 1; i < lower.length - 1; i++) {
    if (lower[i] === '_' && /\d/.test(lower[i - 1]!)) {
      let start = i - 1;
      while (start > 0 && /\d/.test(lower[start - 1]!)) {
        start -= 1;
      }
      if (i + 1 < lower.length && /[a-z]/.test(lower[i + 1]!)) {
        const num = parseInt(lower.slice(start, i), 10);
        if (!isNaN(num)) {
          let family = lower.slice(0, start);
          // Trim trailing underscores
          family = family.replace(/_+$/, '');
          return { family, part: num };
        }
      }
    }
  }

  return null;
}

type OverlayKey = [string, number, string];

function overlayOrderKey(name: string): OverlayKey {
  const lower = name.toLowerCase();
  const family = extractNumberedOverlayFamily(name);
  if (family) {
    return [family.family, family.part, lower];
  }
  return [lower, Number.MAX_SAFE_INTEGER, lower];
}

function compareOverlayKeys(a: OverlayKey, b: OverlayKey): number {
  if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
  if (a[1] !== b[1]) return a[1] - b[1];
  if (a[2] !== b[2]) return a[2] < b[2] ? -1 : 1;
  return 0;
}
