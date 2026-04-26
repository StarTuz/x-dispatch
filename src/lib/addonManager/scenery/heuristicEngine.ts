/**
 * Heuristic Scenery Sorting Engine — TypeScript Port
 *
 * Ported from X-Addon-Oxide's scenery sorter crate (Rust).
 * Source: CURRENT_SCHEMA_VERSION = 17 (see upstream lib.rs).
 * Copyright (c) 2020 Austin Goudge
 * Copyright (c) 2026 StarTuz
 *
 * This module contains the full predictive scoring, structural healing,
 * and category classification logic for scenery_packs.ini ordering.
 */

/**
 * Mirrors the upstream sorter CURRENT_SCHEMA_VERSION. Bump in lockstep with upstream
 * when rule scores/keywords change so drift is visible at a glance.
 */
export const HEURISTIC_SORTER_SCHEMA_VERSION = 17;

// ---------------------------------------------------------------------------
// SceneryCategory — mirrors the upstream sorter category model
// ---------------------------------------------------------------------------

export enum HeuristicCategory {
  Unknown = 'Unknown',
  CustomAirport = 'CustomAirport',
  OrbxAirport = 'OrbxAirport',
  GlobalAirport = 'GlobalAirport',
  Landmark = 'Landmark',
  RegionalOverlay = 'RegionalOverlay',
  RegionalFluff = 'RegionalFluff',
  AirportOverlay = 'AirportOverlay',
  LowImpactOverlay = 'LowImpactOverlay',
  AutoOrthoOverlay = 'AutoOrthoOverlay',
  Library = 'Library',
  OrthoBase = 'OrthoBase',
  GlobalBase = 'GlobalBase',
  SpecificMesh = 'SpecificMesh',
  Mesh = 'Mesh',
  Group = 'Group',
}

export function categoryShortCode(cat: HeuristicCategory): string {
  const codes: Record<HeuristicCategory, string> = {
    [HeuristicCategory.Unknown]: 'UNK',
    [HeuristicCategory.CustomAirport]: 'APT',
    [HeuristicCategory.OrbxAirport]: 'ORX',
    [HeuristicCategory.GlobalAirport]: 'GLO',
    [HeuristicCategory.Landmark]: 'LMK',
    [HeuristicCategory.RegionalOverlay]: 'REG',
    [HeuristicCategory.RegionalFluff]: 'RFL',
    [HeuristicCategory.AirportOverlay]: 'AOV',
    [HeuristicCategory.LowImpactOverlay]: 'LOW',
    [HeuristicCategory.AutoOrthoOverlay]: 'AOO',
    [HeuristicCategory.Library]: 'LIB',
    [HeuristicCategory.OrthoBase]: 'ORT',
    [HeuristicCategory.GlobalBase]: 'GBS',
    [HeuristicCategory.SpecificMesh]: 'MSH',
    [HeuristicCategory.Mesh]: 'MSH',
    [HeuristicCategory.Group]: 'GRP',
  };
  return codes[cat] ?? 'UNK';
}

// ---------------------------------------------------------------------------
// PredictContext — enrichment data from folder scanning
// ---------------------------------------------------------------------------

export interface PredictContext {
  regionFocus?: string;
  hasAirports: boolean;
  hasTiles: boolean;
  objectCount: number;
  facadeCount: number;
  hasAirportProperties: boolean;
}

export function defaultContext(): PredictContext {
  return {
    hasAirports: false,
    hasTiles: false,
    objectCount: 0,
    facadeCount: 0,
    hasAirportProperties: false,
  };
}

// ---------------------------------------------------------------------------
// Rule — a single heuristic scoring rule
// ---------------------------------------------------------------------------

export interface Rule {
  name: string;
  keywords: string[];
  score: number;
  category: HeuristicCategory;
  isExclusion: boolean;
}

// ---------------------------------------------------------------------------
// HeuristicsConfig — the editable "brain"
// ---------------------------------------------------------------------------

export interface HeuristicsConfig {
  rules: Rule[];
  fallbackScore: number;
  overrides: Map<string, number>;
}

export const PINNED_RULE_NAME = 'Pinned / Manual Override';

/**
 * Canonical display/grouping label used by both sorter and INI writer.
 * Faithful port of canonical_section_name from upstream lib.rs (schema v17).
 *
 * Related rules can still exist, but a small set of them render as one section
 * (e.g. "Orbx A Airport" and "Named Airports" both show as "Airports"). Every
 * other rule name flows through verbatim — do NOT add substring-based
 * collapsing; it was tried and lost "Birds", "Global Forests", "SpecificMesh",
 * "AutoOrtho Base", etc. into generic buckets.
 */
export function canonicalSectionName(ruleName: string): string {
  const lower = ruleName.trim().toLowerCase();
  switch (lower) {
    case 'airports':
    case 'named airports':
    case 'orbx a airport':
      return 'Airports';
    case 'airport overlays':
    case 'orbx b / trueearth overlay':
      return 'Airport Overlays';
    default:
      return ruleName.trim();
  }
}

// ---------------------------------------------------------------------------
// Default rules — exact mirror of HeuristicsConfig::default() from Rust
// ---------------------------------------------------------------------------

export function defaultRules(): Rule[] {
  return [
    // --- Tier 1: Top Priority Airports & Manufacturers ---
    {
      name: 'Orbx A Custom',
      keywords: ['orbx_a'],
      score: 12, // Top priority
      category: HeuristicCategory.OrbxAirport,
      isExclusion: false,
    },
    // --- Tier 2: Official Scenery & Overlays ---
    {
      name: 'Official Landmarks',
      keywords: ['x-plane landmarks'],
      score: 14, // Above all overlays
      category: HeuristicCategory.Landmark,
      isExclusion: false,
    },
    // --- Tier 3: High Priority Overlays (Cities, Landmarks) ---
    {
      name: 'Airports',
      keywords: ['charles de gaulle', 'cdg', 'roissy'],
      score: 10, // Must override Global Airports (13)
      category: HeuristicCategory.CustomAirport,
      isExclusion: false,
    },
    {
      name: 'City Enhancements',
      keywords: ['riga', 'london', 'berlin', 'new york', 'enhanced', 'detailed'],
      score: 16,
      category: HeuristicCategory.Landmark,
      isExclusion: false,
    },
    {
      name: 'Landmarks',
      keywords: ['landmarks', 'landmark'],
      score: 16,
      category: HeuristicCategory.Landmark,
      isExclusion: false,
    },
    {
      name: 'Orbx B / TrueEarth Overlay',
      keywords: ['orbx_b', 'trueearth_overlay'],
      score: 18, // Above SimHeaven (20) for regional dominance
      category: HeuristicCategory.RegionalOverlay,
      isExclusion: false,
    },
    {
      name: 'Airport Utilities',
      keywords: ['followme', 'ground_handling'],
      score: 25, // Below SimHeaven (20), above Ortho (50)
      category: HeuristicCategory.AirportOverlay,
      isExclusion: false,
    },
    // --- Tier 4: Regional & World Scenery ---
    {
      name: 'SimHeaven / X-World',
      keywords: ['simheaven', 'x-world', 'w2xp'],
      score: 20, // MUST be BELOW Global Airports (13) in INI load order
      category: HeuristicCategory.RegionalOverlay,
      isExclusion: false,
    },
    {
      name: 'Global Forests',
      keywords: ['global_forests'],
      score: 22, // Below SimHeaven (20)
      category: HeuristicCategory.RegionalFluff,
      isExclusion: false,
    },
    // --- Tier 5: The Pivot (Global Airports) ---
    // AEP Overlay must be declared before Global Airports so first-match wins over
    // the generic 'aep' keyword in Other Scenery (Tier 6). At score 13, canonical
    // section tiebreak ("AEP Overlay" < "Global Airports") places it directly
    // above *GLOBAL_AIRPORTS*, as AEP v2's install instructions require.
    {
      name: 'AEP Overlay',
      keywords: ['aep overlays'],
      score: 13,
      category: HeuristicCategory.AutoOrthoOverlay,
      isExclusion: false,
    },
    {
      name: 'Global Airports',
      keywords: ['global airports', 'global_airports'],
      score: 13, // High Priority: Above Landmarks (14) and SimHeaven (20)
      category: HeuristicCategory.GlobalAirport,
      isExclusion: false,
    },
    // --- Tier 6: Generic Libraries & Fluff ---
    {
      name: 'Other Scenery',
      keywords: ['vfr-objects', 'vfr_objects', 'shoreline', 'aep', 'sealanes'],
      score: 30, // Regional fluff tier, matches fallback_score
      category: HeuristicCategory.RegionalFluff,
      isExclusion: false,
    },
    {
      name: 'Birds',
      keywords: ['birds', 'birdofprey', 'goose', 'pigeon', 'seagulls'],
      score: 19, // Above regional overlays so exclusion zones do not wipe out birds (schema v17)
      category: HeuristicCategory.RegionalFluff,
      isExclusion: false,
    },
    {
      name: 'Libraries',
      keywords: [
        'library',
        'lib',
        'opensceneryx',
        'r2_library',
        'bs2001',
        '3dnl',
        'misterx',
        'zdp',
        'sam',
        'assets',
        'ruscenery',
        'sea_life',
        'world-models',
        'seasons_manager',
      ],
      score: 35,
      category: HeuristicCategory.Library,
      isExclusion: false,
    },
    // --- Tier 6: AutoOrtho & Photo Overlays ---
    {
      name: 'AutoOrtho Overlays',
      keywords: ['yautoortho', 'y_autoortho'],
      score: 48, // Between Libraries (45) and Ortho (50)
      category: HeuristicCategory.AutoOrthoOverlay,
      isExclusion: false,
    },
    {
      name: 'Orbx TrueEarth Orthos',
      keywords: ['orbx_c_', 'orthos'],
      score: 58, // Match standard ortho priority
      category: HeuristicCategory.OrthoBase,
      isExclusion: false,
    },
    {
      name: 'Ortho/Photo',
      keywords: ['ortho', 'photoscenery', 'yortho', 'zortho'],
      score: 58, // Below all overlays, above Mesh (60)
      category: HeuristicCategory.OrthoBase,
      isExclusion: false,
    },
    // --- Tier 7: Mesh & Foundations ---
    {
      name: 'Mesh/Foundation',
      keywords: ['mesh', 'zzz'],
      score: 60,
      category: HeuristicCategory.Mesh,
      isExclusion: false,
    },
    {
      name: 'Orbx D / Mesh',
      keywords: ['orbx_d_', 'orbx_e_'],
      score: 60, // Standard Mesh priority
      category: HeuristicCategory.Mesh,
      isExclusion: false,
    },
    {
      name: 'Exclusion Logic (Overlay/Mesh Tweaks)',
      keywords: ['exclude', 'exclusion'],
      score: 61,
      category: HeuristicCategory.Unknown,
      isExclusion: true,
    },
    {
      name: 'AutoOrtho Base',
      keywords: ['z_autoortho', 'z_ao_'],
      score: 95,
      category: HeuristicCategory.OrthoBase,
      isExclusion: false,
    },
    {
      name: 'Map Enhancement Base',
      keywords: ['xpme'],
      score: 95, // Bottom of stack (same as AutoOrtho Base); XPME FAQ requires lowest priority
      category: HeuristicCategory.OrthoBase,
      isExclusion: false,
    },
  ];
}

export function defaultConfig(): HeuristicsConfig {
  return {
    rules: defaultRules(),
    fallbackScore: 30,
    overrides: new Map(),
  };
}

// ---------------------------------------------------------------------------
// HeuristicSorterModel — the prediction engine
// ---------------------------------------------------------------------------

export interface PredictResult {
  score: number;
  category: HeuristicCategory;
  rule: string;
}

export class HeuristicSorterModel {
  config: HeuristicsConfig;

  constructor(config?: HeuristicsConfig) {
    this.config = config ?? defaultConfig();
  }

  /**
   * Predicts the scenery priority score (0-100) based on the pack name and context.
   * Lower score = higher priority in scenery_packs.ini.
   *
   * Faithful port of the upstream predict_with_rule_name implementation
   * (schema v17 — see HEURISTIC_SORTER_SCHEMA_VERSION).
   */
  predictWithRuleName(name: string, context: PredictContext): PredictResult {
    // 1. Check for manual overrides first (Sticky Sort / Pinned)
    const override = this.config.overrides.get(name);
    if (override !== undefined) {
      return { score: override, category: HeuristicCategory.Unknown, rule: PINNED_RULE_NAME };
    }

    const nameLower = name.toLowerCase();

    // Exclude service/utility packs from airport detection
    const isServicePack =
      nameLower.includes('vehicle') ||
      nameLower.includes('groundservice') ||
      nameLower.includes('followme') ||
      nameLower.includes('jetways') ||
      nameLower.includes('worldjetways') ||
      nameLower.includes('ground_service') ||
      nameLower.includes('static_and_animated');

    // Companion packs supplement an airport but are NOT airports themselves.
    // They have BOTH:
    //   1. Mesh/terrain keywords (mesh, terrain, 3dgrass, grass, sealane)
    //   2. Airport identifiers (ICAO codes or airport-specific branding like Orbx, FlyTampa)
    // Examples: EGLL_MESH, PAKT_Terrain, Orbx_B_EGLC_LondonCity_Mesh
    // Counter-examples: zzz_UHD_Mesh_V4 (no airport identifier)
    const hasMeshKeyword =
      nameLower.includes('mesh') ||
      nameLower.includes('terrain') ||
      nameLower.includes('3dgrass') ||
      nameLower.includes('grass') ||
      nameLower.includes('sealane');

    const words = name.split(/[^a-zA-Z0-9]+/);
    const hasAirportIdentifier =
      words.some((w) => w.length === 4 && /^[A-Z]+$/.test(w)) ||
      nameLower.startsWith('orbx_') ||
      nameLower.includes('flytampa') ||
      nameLower.includes('skyline') ||
      nameLower.includes('boundless') ||
      nameLower.includes('axonos') ||
      nameLower.includes('taimodels');

    const isCompanionPack = hasMeshKeyword && hasAirportIdentifier;

    if (isCompanionPack) {
      // Orbx B/C mesh companions are airport-specific, score higher than generic mesh
      if (
        (nameLower.startsWith('orbx_b_') || nameLower.startsWith('orbx_c_')) &&
        nameLower.includes('mesh')
      ) {
        return { score: 50, category: HeuristicCategory.SpecificMesh, rule: 'SpecificMesh' };
      }
      // Other companion packs (airport-specific terrain/mesh) go to SpecificMesh tier
      return { score: 50, category: HeuristicCategory.SpecificMesh, rule: 'SpecificMesh' };
    }

    // Detection for common airport patterns
    const hasAirportKeyword =
      !isServicePack &&
      (nameLower.includes('airport') ||
        nameLower.includes('apt') ||
        nameLower.includes('airfield') ||
        nameLower.includes('airstrip') ||
        nameLower.includes('hydrobase') ||
        nameLower.includes('heliport') ||
        nameLower.includes('helicopter') ||
        nameLower.includes('seaplane') ||
        nameLower.includes('panc---anchorage'));

    const hasIcao =
      !isServicePack &&
      words.some(
        (w) =>
          w.length === 4 &&
          /[A-Z]/.test(w) &&
          /^[A-Z0-9]+$/.test(w) &&
          // Avoid version tokens like XP12 being treated as ICAO.
          !w.startsWith('XP')
      );

    const isAirport = hasAirportKeyword || hasIcao;

    // Rule matching — first match wins
    let matchedRuleName: string | undefined;
    let matchedCategory: HeuristicCategory | undefined;
    let score: number | undefined;

    for (const rule of this.config.rules) {
      const matches = rule.keywords.some((k) => nameLower.includes(k));
      if (matches) {
        if (rule.isExclusion) {
          if (!isAirport) {
            score = rule.score;
            matchedRuleName = rule.name;
            matchedCategory = rule.category;
            break;
          }
        } else {
          score = rule.score;
          matchedRuleName = rule.name;
          matchedCategory = rule.category;
          break;
        }
      }
    }

    // Orbx A sub-ordering: location-specific packs (airports, landmarks, cities)
    // must sort ABOVE regional TrueEarth packs within the same Orbx A tier.
    // TrueEarth regional packs stay at 12, location-specific airports get 11.
    // Orbx landmark packs also stay at 11 (above regional), but with a distinct
    // rule label so they don't merge into Airports sections. (schema v17)
    if (matchedRuleName === 'Orbx A Custom') {
      const isTrueearth = nameLower.includes('trueearth') || nameLower.includes('_te_');
      const isLandmarkPack = nameLower.includes('landmark') || nameLower.includes('landmarks');
      if (isLandmarkPack) {
        score = 11;
        matchedRuleName = 'Orbx A Landmarks';
        matchedCategory = HeuristicCategory.Landmark;
      } else if (!isTrueearth) {
        score = 11;
        matchedRuleName = 'Orbx A Airport';
        matchedCategory = HeuristicCategory.OrbxAirport;
      }
    }

    // XPME overlay packs (e.g. "XPME_Overlays") must NOT be sunk to the
    // bottom of the stack by the generic "xpme" keyword in Map Enhancement
    // Base. The base rule is only for XPME Base ortho packages
    // (XPME_South_America, XPME_Europe, etc.).
    //
    // XPME_Overlays contains environmental DSF overlays (roads, forests, autogen
    // exclusions) that sit ON TOP of the XPME satellite base imagery. Per the
    // X-Plane scenery order (X-Plained.com, SimHeaven FAQ), these "overlay photo
    // sceneries" belong BELOW libraries (40) but ABOVE the base satellite packs
    // (95). Score 48 mirrors yAutoOrtho_Overlays — the direct equivalent for
    // Ortho4XP-based workflows. Score 12 (the old value) wrongly placed
    // XPME_Overlays ABOVE Global Airports (13), breaking exclusion zone ordering.
    if (nameLower.includes('xpme') || nameLower.includes('x-plane_map_enhancement')) {
      if (nameLower.includes('overlay')) {
        return {
          score: 48,
          category: HeuristicCategory.AutoOrthoOverlay,
          rule: 'Map Enhancement Overlays',
        };
      } else {
        return { score: 95, category: HeuristicCategory.OrthoBase, rule: 'Map Enhancement Base' };
      }
    }
    if (matchedRuleName === 'Map Enhancement Base' && nameLower.includes('overlay')) {
      score = 48;
      matchedRuleName = 'Map Enhancement Overlays';
      matchedCategory = HeuristicCategory.AutoOrthoOverlay;
    }

    // Airport packs should never be demoted by generic keyword matches.
    // e.g. "EGLL_LONDON_TAIMODELS" matches "london" in City Enhancements (score 16),
    // but it's clearly a custom airport and must stay at airport priority (score 10).
    // Override range: above Official Landmarks (14) and below SpecificMesh (50),
    // excluding Global Airports which must keep its own dedicated score.
    // Uses rule NAME check (not score value) so it works with any config version.
    // When hasAirportKeyword is true (name explicitly says "airport"/"heliport"/
    // "helicopter"/etc.), promotion also overrides Ortho/Mesh tiers (score >= 50)
    // since strong name evidence trumps incidental tool-name keyword matches
    // (e.g. "MontanaHelicopterDestinations_Ortho4XP130" matching "ortho").
    if (isAirport && !nameLower.includes('overlay')) {
      if (score !== undefined) {
        const isGlobalAirports = matchedRuleName === 'Global Airports';
        if (score > 14 && (score < 50 || hasAirportKeyword) && !isGlobalAirports) {
          score = 10;
          matchedRuleName = 'Airports';
          matchedCategory = HeuristicCategory.CustomAirport;
        }
      }
    }

    // Resolve final score/category
    let finalScore: number;
    let finalCategory: HeuristicCategory;
    let ruleName: string;

    if (score !== undefined) {
      finalScore = score;
      finalCategory = matchedCategory ?? HeuristicCategory.Unknown;
      ruleName = matchedRuleName ?? 'Unknown';
    } else if (isAirport && !nameLower.includes('overlay')) {
      finalScore = 10;
      finalCategory = HeuristicCategory.CustomAirport;
      ruleName = 'Airports';
    } else if (
      context.hasAirports &&
      !nameLower.includes('overlay') &&
      !nameLower.includes('library') &&
      !nameLower.includes('landmark') &&
      (!nameLower.includes('base') || hasIcao || hasAirportKeyword)
    ) {
      finalScore = 10;
      finalCategory = HeuristicCategory.CustomAirport;
      ruleName = 'Airports';
    } else if (nameLower.includes('overlay') || nameLower.includes('static')) {
      finalScore = 12;
      finalCategory = HeuristicCategory.AirportOverlay;
      ruleName = 'Airport Overlays';
    } else if (nameLower.startsWith('z') || nameLower.startsWith('y')) {
      finalScore = 50;
      finalCategory = HeuristicCategory.Mesh;
      ruleName = 'Y/Z Prefix Scenery';
    } else if (context.hasTiles && !context.hasAirports) {
      const isProtectedOverlay =
        nameLower.includes('simheaven') ||
        nameLower.includes('x-world') ||
        nameLower.includes('autoortho') ||
        nameLower.includes('forests') ||
        nameLower.includes('birds') ||
        nameLower.includes('library') ||
        nameLower.includes('overlay') ||
        nameLower.includes('static');

      if (isProtectedOverlay) {
        finalScore = this.config.fallbackScore;
        finalCategory = HeuristicCategory.RegionalOverlay;
        ruleName = 'Other Scenery';
      } else {
        finalScore = 60;
        finalCategory = HeuristicCategory.Mesh;
        ruleName = 'Mesh/Terrain (Healed)';
      }
    } else {
      finalScore = this.config.fallbackScore;
      finalCategory = HeuristicCategory.LowImpactOverlay;
      ruleName = 'Other Scenery';
    }

    // --- Structural Healing (Option B: Pure heuristic sorter) ---
    // If the category is still Unknown or a broad fallback, use structural signals
    // to refine it. Note: RegionalFluff is NOT included here because it's assigned
    // by specific rules (Birds, Global Forests) that should not be overridden.
    // RegionalOverlay / AutoOrthoOverlay are already correctly assigned by explicit
    // rules above and are deliberately excluded from the healable set.
    const healableCategories = new Set<HeuristicCategory>([
      HeuristicCategory.Unknown,
      HeuristicCategory.LowImpactOverlay,
      HeuristicCategory.Mesh,
    ]);
    if (healableCategories.has(finalCategory)) {
      // 1. Urban Enhancement (City Scenery)
      if ((context.objectCount > 50 || context.facadeCount > 20) && !context.hasAirports) {
        finalCategory = HeuristicCategory.Landmark;
        finalScore = 16;
      }
      // 2. Airport Specific Enhancements (Structural signal)
      else if (context.hasAirportProperties && !context.hasAirports) {
        finalCategory = HeuristicCategory.AirportOverlay;
        finalScore = 14;
      }
      // 3. Foundation Detection
      else if (context.hasTiles && !context.hasAirports) {
        // If it looks like a base ortho (lots of polys, no objects)
        if (context.objectCount === 0 && context.facadeCount === 0) {
          finalCategory = HeuristicCategory.OrthoBase;
          finalScore = 55;
        } else {
          finalCategory = HeuristicCategory.Mesh;
          finalScore = 60;
        }
      }
    }

    // Pro Mode: Region Biasing
    if (context.regionFocus && nameLower.includes(context.regionFocus.toLowerCase())) {
      finalScore = Math.max(0, finalScore - 1);
    }

    return { score: finalScore, category: finalCategory, rule: ruleName };
  }
}
