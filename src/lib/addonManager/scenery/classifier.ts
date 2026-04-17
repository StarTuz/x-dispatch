// src/lib/addonManager/scenery/classifier.ts
//
// Replaced: The original 8-step decision tree classifier has been removed.
// Classification is now delegated to BitNet's predictive heuristic engine
// (ported from X-Addon-Oxide, schema v17 — see BITNET_SCHEMA_VERSION in bitnet.ts).
//
// This adapter maps BitNet results back to X-Dispatch's SceneryPriority enum
// for backwards compatibility with existing UI components.
import { type SceneryClassification, SceneryPriority } from '../core/types';
import { BitNetCategory, BitNetModel, type PredictContext } from './bitnet';

// Singleton model instance — initialized once with default rules
const model = new BitNetModel();

/**
 * Classify a scenery folder using BitNet heuristics.
 *
 * Replaces the naive decision tree. Still returns SceneryPriority for
 * backwards compat, but the ordering is now driven by BitNet scores.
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
 * Map BitNet's granular category to X-Dispatch's coarser priority tiers.
 *
 * This is a lossy mapping — BitNet has 15 categories vs X-Dispatch's 9.
 * The actual sort order is now determined by BitNet scores, not this enum.
 */
function mapCategoryToPriority(category: BitNetCategory): SceneryPriority {
  switch (category) {
    case BitNetCategory.CustomAirport:
    case BitNetCategory.OrbxAirport:
      return SceneryPriority.Airport;

    case BitNetCategory.GlobalAirport:
      return SceneryPriority.DefaultAirport;

    case BitNetCategory.Landmark:
    case BitNetCategory.RegionalOverlay:
    case BitNetCategory.RegionalFluff:
    case BitNetCategory.AirportOverlay:
    case BitNetCategory.LowImpactOverlay:
    case BitNetCategory.AutoOrthoOverlay:
      return SceneryPriority.Overlay;

    case BitNetCategory.Library:
      return SceneryPriority.FixedHighPriority;

    case BitNetCategory.OrthoBase:
    case BitNetCategory.GlobalBase:
      return SceneryPriority.AirportMesh;

    case BitNetCategory.SpecificMesh:
    case BitNetCategory.Mesh:
      return SceneryPriority.Mesh;

    case BitNetCategory.Group:
      return SceneryPriority.Other;

    case BitNetCategory.Unknown:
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
