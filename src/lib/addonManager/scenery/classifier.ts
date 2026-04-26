// src/lib/addonManager/scenery/classifier.ts
//
// Replaced: The original 8-step decision tree classifier has been removed.
// Classification is now delegated to HeuristicSorter's predictive heuristic engine
// (ported from X-Addon-Oxide, schema v17 — see HEURISTIC_SORTER_SCHEMA_VERSION in heuristicEngine.ts).
//
// This adapter maps heuristic sorter results back to X-Dispatch's SceneryPriority enum
// for backwards compatibility with existing UI components.
import { type SceneryClassification, SceneryPriority } from '../core/types';
import { HeuristicCategory, HeuristicSorterModel, type PredictContext } from './heuristicEngine';

// Singleton model instance — initialized once with default rules
const model = new HeuristicSorterModel();

/**
 * Classify a scenery folder using heuristic sorter rules.
 *
 * Replaces the naive decision tree. Still returns SceneryPriority for
 * backwards compat, but the ordering is now driven by heuristic scores.
 */
export function classifyScenery(folderName: string, scan: SceneryClassification): SceneryPriority {
  const context: PredictContext = {
    hasAirports: scan.hasAptDat,
    hasTiles: scan.hasDsf,
    objectCount: 0,
    facadeCount: 0,
    hasAirportProperties: false,
  };

  const result = model.predictWithRuleName(folderName, context);
  return mapCategoryToPriority(result.category);
}

/**
 * Map the heuristic engine's granular category to X-Dispatch's coarser priority tiers.
 *
 * This is a lossy mapping — HeuristicSorter has 15 categories vs X-Dispatch's 9.
 * The actual sort order is now determined by heuristic scores, not this enum.
 */
function mapCategoryToPriority(category: HeuristicCategory): SceneryPriority {
  switch (category) {
    case HeuristicCategory.CustomAirport:
    case HeuristicCategory.OrbxAirport:
      return SceneryPriority.Airport;

    case HeuristicCategory.GlobalAirport:
      return SceneryPriority.DefaultAirport;

    case HeuristicCategory.Landmark:
    case HeuristicCategory.RegionalOverlay:
    case HeuristicCategory.RegionalFluff:
    case HeuristicCategory.AirportOverlay:
    case HeuristicCategory.LowImpactOverlay:
    case HeuristicCategory.AutoOrthoOverlay:
      return SceneryPriority.Overlay;

    case HeuristicCategory.Library:
      return SceneryPriority.FixedHighPriority;

    case HeuristicCategory.OrthoBase:
    case HeuristicCategory.GlobalBase:
      return SceneryPriority.AirportMesh;

    case HeuristicCategory.SpecificMesh:
    case HeuristicCategory.Mesh:
      return SceneryPriority.Mesh;

    case HeuristicCategory.Group:
      return SceneryPriority.Other;

    case HeuristicCategory.Unknown:
    default:
      return SceneryPriority.Unrecognized;
  }
}

/**
 * Get display label for a priority tier.
 * Kept for backwards compatibility with UI components.
 */
export function getPriorityLabel(priority: SceneryPriority): string {
  switch (priority) {
    case SceneryPriority.FixedHighPriority:
      return 'Library';
    case SceneryPriority.Airport:
      return 'Airport';
    case SceneryPriority.DefaultAirport:
      return 'Default';
    case SceneryPriority.Library:
      return 'Library';
    case SceneryPriority.Other:
      return 'Other';
    case SceneryPriority.Overlay:
      return 'Overlay';
    case SceneryPriority.AirportMesh:
      return 'Ortho/Base';
    case SceneryPriority.Mesh:
      return 'Mesh';
    case SceneryPriority.Unrecognized:
      return 'Unknown';
  }
}
