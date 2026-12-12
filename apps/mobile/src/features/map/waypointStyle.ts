import type { MapFilterKey } from "./i18n.ts";
import type { MapLayerColors } from "./tokensAdapter.ts";
import type { VenuePoi } from "./venue.ts";

/**
 * Semantic waypoint categories uniting the top filter chips and map pins.
 * Pure TypeScript: zero React, zero raw hex literals, zero Turkish cedillas.
 */
export type WaypointKind = "stage" | "food" | "wc" | "info" | "medical" | "water" | "exit";

export function resolvePoiWaypointKind(poi: Pick<VenuePoi, "category" | "slug">): WaypointKind {
  switch (poi.slug) {
    case "medical":
      return "medical";
    case "wc":
      return "wc";
    case "info":
      return "info";
    case "water":
      return "water";
    case "exit":
      return "exit";
    default:
      return poi.category === "food" ? "food" : "stage";
  }
}

export function filterKeyToWaypointKind(filter: MapFilterKey): WaypointKind {
  switch (filter) {
    case "scene":
      return "stage";
    case "mancare":
      return "food";
    case "wc":
      return "wc";
    case "info":
      return "info";
    case "medical":
      return "medical";
  }
}

export function resolveWaypointColor(kind: WaypointKind, colors: MapLayerColors): string {
  switch (kind) {
    case "stage":
      return colors.pinStage;
    case "food":
      return colors.pinFood;
    case "wc":
      return colors.pinWc;
    case "info":
      return colors.pinInfo;
    case "medical":
      return colors.pinMedical;
    case "water":
      return colors.pinWater;
    case "exit":
      return colors.pinExit;
  }
}

function isLightHex(hexColor: string): boolean {
  const clean = hexColor.trim();
  if (clean.length !== 7 || clean[0] !== "#") return false;
  const r = Number.parseInt(clean.slice(1, 3), 16);
  const g = Number.parseInt(clean.slice(3, 5), 16);
  const b = Number.parseInt(clean.slice(5, 7), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.52;
}

export function resolveWaypointIconColor(kind: WaypointKind, colors: MapLayerColors): string {
  const fill = resolveWaypointColor(kind, colors);
  return isLightHex(fill) ? colors.pinDarkInk : colors.pinIconInk;
}
