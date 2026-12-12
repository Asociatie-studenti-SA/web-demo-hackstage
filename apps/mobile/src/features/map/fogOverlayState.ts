/**
 * Interactive Fog-of-War controller, coordinate projection, admin bypass,
 * and Medical Emergency / Storm Mode temporary override state.
 *
 * Pure TypeScript: zero React, zero raw hex literals, Node/SSR safe.
 */

import { SCORING_GRID } from "./fogEngine.ts";
import { VENUE_CENTER, type LatLng, type VenuePoi } from "./venue.ts";

export const MAP_WORLD_WIDTH = 1200;
export const MAP_WORLD_HEIGHT = 630;

export const MAP_BOUNDS = Object.freeze({
  minLng: 28.636,
  maxLng: 28.6402,
  minLat: 43.9502,
  maxLat: 43.9538,
});

export const FOG_VISUAL_CONSTANTS = Object.freeze({
  unexploredOpacity: 0.95,
  revealRadiusPx: 74,
  userHaloRadiusPx: 82,
  trailMinSpacingPx: 16,
  walkStepWorldPx: 36,
  revealRadiusScoringCells: 2,
});

export const MAP_FOG_STORAGE_KEY = "stagebuddy_map_fog_v1";

const METERS_PER_DEG_LAT = 111_320;
const METERS_PER_DEG_LNG = METERS_PER_DEG_LAT * Math.cos((VENUE_CENTER.lat * Math.PI) / 180);
const SCORING_CELL_SIZE_M = SCORING_GRID.cellSizeM;
const SCORING_ORIGIN = Object.freeze({
  lat: VENUE_CENTER.lat - (SCORING_GRID.rows * SCORING_CELL_SIZE_M) / 2 / METERS_PER_DEG_LAT,
  lng: VENUE_CENTER.lng - (SCORING_GRID.cols * SCORING_CELL_SIZE_M) / 2 / METERS_PER_DEG_LNG,
});

export type WalkDirection = "up" | "down" | "left" | "right";
export type FogOverrideMode = "none" | "medical_emergency" | "storm_mode";

export interface WorldPoint {
  readonly x: number;
  readonly y: number;
}

export interface FogTrailPoint extends WorldPoint, LatLng {}

export interface FogExplorationSnapshot {
  readonly revealedPoints: readonly FogTrailPoint[];
  readonly unlockedCellKeys: readonly string[];
  readonly exploredDistanceM: number;
}

export interface MapFogControllerState {
  readonly userPosition: LatLng;
  readonly userWorldPt: WorldPoint;
  readonly revealedPoints: readonly FogTrailPoint[];
  readonly unlockedCellKeys: readonly string[];
  readonly exploredDistanceM: number;
  readonly overrideMode: FogOverrideMode;
  readonly preOverrideSnapshot: FogExplorationSnapshot | null;
}

export interface EffectiveFogVisibility {
  readonly fogVisible: boolean;
  readonly opacity: number;
  readonly reason: "normal_exploration" | "admin_bypass" | "medical_emergency" | "storm_mode";
}

export function isFogBypassedForRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "wbt_ops";
}

export function projectLatLngToWorld(point: LatLng): WorldPoint {
  const x = ((point.lng - MAP_BOUNDS.minLng) / (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng)) * 560 + 500;
  const y = (1 - (point.lat - MAP_BOUNDS.minLat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat)) * 400 + 120;
  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}

export function unprojectWorldToLatLng(pt: WorldPoint): LatLng {
  const lng =
    ((pt.x - 500) / 560) * (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng) + MAP_BOUNDS.minLng;
  const lat =
    (1 - (pt.y - 120) / 400) * (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat) + MAP_BOUNDS.minLat;
  return {
    lat: Math.round(lat * 100000) / 100000,
    lng: Math.round(lng * 100000) / 100000,
  };
}

export function isInsideVenueBounds(point: LatLng): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= MAP_BOUNDS.minLat - 0.002 &&
    point.lat <= MAP_BOUNDS.maxLat + 0.002 &&
    point.lng >= MAP_BOUNDS.minLng - 0.002 &&
    point.lng <= MAP_BOUNDS.maxLng + 0.002
  );
}

function clampWorldPoint(pt: WorldPoint): WorldPoint {
  const pad = 40;
  return {
    x: Math.round(Math.max(pad, Math.min(MAP_WORLD_WIDTH - pad, pt.x)) * 10) / 10,
    y: Math.round(Math.max(pad, Math.min(MAP_WORLD_HEIGHT - pad, pt.y)) * 10) / 10,
  };
}

function metersBetween(a: LatLng, b: LatLng): number {
  const dEast = (b.lng - a.lng) * METERS_PER_DEG_LNG;
  const dNorth = (b.lat - a.lat) * METERS_PER_DEG_LAT;
  return Math.hypot(dEast, dNorth);
}

export function scoringCellsInRadius(
  pos: LatLng,
  radiusCells = FOG_VISUAL_CONSTANTS.revealRadiusScoringCells,
): string[] {
  const east = (pos.lng - SCORING_ORIGIN.lng) * METERS_PER_DEG_LNG;
  const north = (pos.lat - SCORING_ORIGIN.lat) * METERS_PER_DEG_LAT;
  const cx = Math.floor(east / SCORING_CELL_SIZE_M);
  const cy = Math.floor(north / SCORING_CELL_SIZE_M);
  const rSq = radiusCells * radiusCells;
  const keys: string[] = [];

  for (let dy = -radiusCells; dy <= radiusCells; dy += 1) {
    for (let dx = -radiusCells; dx <= radiusCells; dx += 1) {
      if (dx * dx + dy * dy > rSq) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x >= 0 && x < SCORING_GRID.cols && y >= 0 && y < SCORING_GRID.rows) {
        keys.push(`${x}:${y}`);
      }
    }
  }
  return keys;
}

export function createInitialFogControllerState(
  startPos: LatLng = VENUE_CENTER,
): MapFogControllerState {
  const clampedWorld = clampWorldPoint(projectLatLngToWorld(startPos));
  const initialTrail: FogTrailPoint = {
    x: clampedWorld.x,
    y: clampedWorld.y,
    lat: startPos.lat,
    lng: startPos.lng,
  };
  return {
    userPosition: { lat: startPos.lat, lng: startPos.lng },
    userWorldPt: clampedWorld,
    revealedPoints: [initialTrail],
    unlockedCellKeys: scoringCellsInRadius(startPos),
    exploredDistanceM: 0,
    overrideMode: "none",
    preOverrideSnapshot: null,
  };
}

export function moveUserToWorldPoint(
  state: MapFogControllerState,
  nextPt: WorldPoint,
  isAdmin: boolean,
): MapFogControllerState {
  const clamped = clampWorldPoint(nextPt);
  const nextPos = unprojectWorldToLatLng(clamped);
  const stepDistM = Math.round(metersBetween(state.userPosition, nextPos));

  if (state.overrideMode !== "none" || isAdmin) {
    return {
      ...state,
      userPosition: nextPos,
      userWorldPt: clamped,
    };
  }

  const farEnoughFromTrail = state.revealedPoints.every(
    (pt) => Math.hypot(pt.x - clamped.x, pt.y - clamped.y) >= FOG_VISUAL_CONSTANTS.trailMinSpacingPx,
  );
  const nextTrail = farEnoughFromTrail
    ? [
        ...state.revealedPoints,
        { x: clamped.x, y: clamped.y, lat: nextPos.lat, lng: nextPos.lng },
      ]
    : state.revealedPoints;

  const cellSet = new Set(state.unlockedCellKeys);
  for (const key of scoringCellsInRadius(nextPos)) {
    cellSet.add(key);
  }

  return {
    ...state,
    userPosition: nextPos,
    userWorldPt: clamped,
    revealedPoints: nextTrail,
    unlockedCellKeys: [...cellSet],
    exploredDistanceM: state.exploredDistanceM + stepDistM,
  };
}

export function stepUserPosition(
  state: MapFogControllerState,
  direction: WalkDirection,
  isAdmin: boolean,
): MapFogControllerState {
  const step = FOG_VISUAL_CONSTANTS.walkStepWorldPx;
  const delta: Record<WalkDirection, WorldPoint> = {
    up: { x: 0, y: -step },
    down: { x: 0, y: step },
    left: { x: -step, y: 0 },
    right: { x: step, y: 0 },
  };
  const d = delta[direction];
  return moveUserToWorldPoint(
    state,
    { x: state.userWorldPt.x + d.x, y: state.userWorldPt.y + d.y },
    isAdmin,
  );
}

export function enterFogOverride(
  state: MapFogControllerState,
  mode: Exclude<FogOverrideMode, "none">,
): MapFogControllerState {
  const snapshot: FogExplorationSnapshot =
    state.overrideMode === "none"
      ? {
          revealedPoints: [...state.revealedPoints],
          unlockedCellKeys: [...state.unlockedCellKeys],
          exploredDistanceM: state.exploredDistanceM,
        }
      : state.preOverrideSnapshot ?? {
          revealedPoints: [...state.revealedPoints],
          unlockedCellKeys: [...state.unlockedCellKeys],
          exploredDistanceM: state.exploredDistanceM,
        };

  return {
    ...state,
    overrideMode: mode,
    preOverrideSnapshot: snapshot,
  };
}

export function exitFogOverride(state: MapFogControllerState): MapFogControllerState {
  if (state.overrideMode === "none" && !state.preOverrideSnapshot) {
    return state;
  }
  const snapshot = state.preOverrideSnapshot;
  return {
    ...state,
    revealedPoints: snapshot ? [...snapshot.revealedPoints] : state.revealedPoints,
    unlockedCellKeys: snapshot ? [...snapshot.unlockedCellKeys] : state.unlockedCellKeys,
    exploredDistanceM: snapshot ? snapshot.exploredDistanceM : state.exploredDistanceM,
    overrideMode: "none",
    preOverrideSnapshot: null,
  };
}

export function resolveMapFogVisibility(
  state: MapFogControllerState,
  isAdmin: boolean,
): EffectiveFogVisibility {
  if (isAdmin) {
    return { fogVisible: false, opacity: 0, reason: "admin_bypass" };
  }
  if (state.overrideMode === "medical_emergency") {
    return { fogVisible: false, opacity: 0, reason: "medical_emergency" };
  }
  if (state.overrideMode === "storm_mode") {
    return { fogVisible: false, opacity: 0, reason: "storm_mode" };
  }
  return {
    fogVisible: true,
    opacity: FOG_VISUAL_CONSTANTS.unexploredOpacity,
    reason: "normal_exploration",
  };
}

export function findNearestPoiForPosition(
  position: LatLng,
  candidates: readonly VenuePoi[],
): VenuePoi {
  if (candidates.length === 0) {
    throw new Error("findNearestPoiForPosition requires at least one candidate POI");
  }
  let best = candidates[0]!;
  let bestDist = metersBetween(position, best.position);
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i]!;
    const dist = metersBetween(position, candidate.position);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

export function serializeFogControllerState(state: MapFogControllerState): string {
  return JSON.stringify(state);
}

export function parseFogControllerState(raw: string | null | undefined): MapFogControllerState | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MapFogControllerState> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (
      !parsed.userPosition ||
      typeof parsed.userPosition.lat !== "number" ||
      typeof parsed.userPosition.lng !== "number" ||
      !Array.isArray(parsed.revealedPoints) ||
      !Array.isArray(parsed.unlockedCellKeys)
    ) {
      return null;
    }
    const worldPt = clampWorldPoint(projectLatLngToWorld(parsed.userPosition));
    const overrideMode: FogOverrideMode =
      parsed.overrideMode === "medical_emergency" || parsed.overrideMode === "storm_mode"
        ? parsed.overrideMode
        : "none";
    return {
      userPosition: parsed.userPosition,
      userWorldPt: parsed.userWorldPt ?? worldPt,
      revealedPoints: parsed.revealedPoints,
      unlockedCellKeys: parsed.unlockedCellKeys,
      exploredDistanceM:
        typeof parsed.exploredDistanceM === "number" && Number.isFinite(parsed.exploredDistanceM)
          ? parsed.exploredDistanceM
          : 0,
      overrideMode,
      preOverrideSnapshot: parsed.preOverrideSnapshot ?? null,
    };
  } catch {
    return null;
  }
}

export function loadFogControllerState(): MapFogControllerState {
  if (typeof window === "undefined") {
    return createInitialFogControllerState();
  }
  try {
    const raw = window.localStorage.getItem(MAP_FOG_STORAGE_KEY);
    return parseFogControllerState(raw) ?? createInitialFogControllerState();
  } catch {
    return createInitialFogControllerState();
  }
}

export function saveFogControllerState(state: MapFogControllerState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MAP_FOG_STORAGE_KEY, serializeFogControllerState(state));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}
