import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, {
  Circle,
  Defs,
  Line,
  Mask,
  Pattern,
  Polyline,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import {
  CAMERA_LOCK,
  EDGE_ZOOM,
  FOG_TINT_ALPHA,
  FOG_VISUAL_CONSTANTS,
  MAP_LAYERS,
  MAP_WORLD_HEIGHT,
  MAP_WORLD_WIDTH,
  SAFETY_POIS,
  VENUE_CENTER,
  VENUE_POIS,
  VENUE_WALK_EDGES,
  WaypointGlyph,
  WaypointPinMarker,
  assertSafetyAboveFog,
  buildShareCard,
  canShareFogCard,
  computeExploredPct,
  createEdgeZoomState,
  createInitialFogControllerState,
  detentToZoom,
  enterFogOverride,
  exitFogOverride,
  filterKeyToWaypointKind,
  findNearestPoiForPosition,
  findNearestStormPoint,
  formatExploredLabel,
  formatTraseuSummary,
  getLayerZIndex,
  getMapCopy,
  getMapLayerColors,
  isFogBypassedForRole,
  isInsideVenueBounds,
  loadFogControllerState,
  moveUserToWorldPoint,
  nudgeEdgeZoom,
  projectLatLngToWorld,
  resolveFogRender,
  resolveMapFogVisibility,
  resolvePoiWaypointKind,
  resolveWaypointColor,
  resolveWaypointIconColor,
  saveFogControllerState,
  solveTraseu,
  stepUserPosition,
  visibleFriendPins,
  withAlpha,
  zonesExplored,
  type EdgeZoomState,
  type FriendLocation,
  type MapFilterKey,
  type MapFogControllerState,
  type MapLayerColors,
  type Traseu,
  type VenuePoi,
  type WalkDirection,
} from "../../src/features/map/index.ts";
import {
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  getRouteGuardRedirect,
} from "../../src/features/map/sharedBridge.mjs";
import { useAppState, type AppStateContextValue } from "../../src/state/AppStateContext";
import type { Locale, ThemeMode } from "../../../../packages/shared/src/index.ts";

/**
 * Tab Hartă (Pages 5–7). Renders the strict 8-layer Z-Order with Z-5 safety
 * pins above the Z-3 Skia/SVG Fog-of-War, the dotted orchid Traseu polyline,
 * a 14-detent Edge-Zoom stepper, persistent Fog-of-War exploration for attendees
 * (bypassed for admin/wbt_ops), temporary full fog lift on Medical Emergency
 * (+1h food review) and Storm Mode with exact snapshot restoration, and walk
 * controls — all styled via StyleSheet.create off shared tokens.
 *
 * MapLibre runs with `androidView="texture"` (never a GLSurfaceView, so the
 * Skia mist composites correctly), pitch 0 and bearing 0 locked.
 */

/** Demo flag for the Indoor Walk Simulator; production builds read `__DEV__`. */
const DEMO_SIMULATOR_ENABLED = false;

const NIBIRU_MAP_URI = "./harta-nibiru-2026.webp";

/**
 * Fog texture tile: soft cumulus clouds (seeded, stable). Each cloud is a flat base
 * plus a row of round puffs, bigger in the middle, drawn in three soft layers:
 * a dark shadow below, the light body, and a brighter highlight on top-left.
 */
const FOG_TEXTURE_TILE = 420;
type CloudPuffLayer = "shadow" | "body" | "highlight";
interface CloudPuff {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly layer: CloudPuffLayer;
}
const FOG_TEXTURE = (() => {
  let seed = 0x6e1b1;
  const rand = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed / 0x100000000;
  };
  const puffs: CloudPuff[] = [];
  const CLOUDS = 6;
  for (let c = 0; c < CLOUDS; c++) {
    // Spread clouds on a loose grid so they do not pile up in one corner.
    const cellX = (c % 3) / 3;
    const cellY = Math.floor(c / 3) / 2;
    const x = (cellX + rand() * 0.22) * FOG_TEXTURE_TILE;
    const y = (cellY + 0.1 + rand() * 0.25) * FOG_TEXTURE_TILE;
    const width = 90 + rand() * 70;
    const count = 4 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const bulge = Math.sin(t * Math.PI); // 0 at the ends, 1 in the middle
      const r = 16 + bulge * (18 + rand() * 14);
      const cx = x + t * width;
      const cy = y - bulge * (10 + rand() * 8);
      puffs.push({ cx, cy: cy + r * 0.35, r: r * 1.05, layer: "shadow" });
      puffs.push({ cx, cy, r, layer: "body" });
      if (bulge > 0.4) {
        puffs.push({ cx: cx - r * 0.25, cy: cy - r * 0.3, r: r * 0.6, layer: "highlight" });
      }
    }
    // Flat cloud base that joins the puffs.
    for (let i = 0; i <= 3; i++) {
      puffs.push({ cx: x + (i / 3) * width, cy: y + 12, r: 18, layer: "body" });
    }
  }
  const order: Record<CloudPuffLayer, number> = { shadow: 0, body: 1, highlight: 2 };
  puffs.sort((p1, p2) => order[p1.layer] - order[p2.layer]);
  // Repeat every puff at the 8 neighbouring tile offsets so clouds crossing an
  // edge continue in the next tile and the pattern has no visible seams.
  const offsets = [-1, 0, 1].flatMap((ox) => [-1, 0, 1].map((oy) => [ox, oy] as const));
  return puffs.flatMap((puff) =>
    offsets
      .map(([ox, oy]) => ({ ...puff, cx: puff.cx + ox * FOG_TEXTURE_TILE, cy: puff.cy + oy * FOG_TEXTURE_TILE }))
      .filter(
        (pf) =>
          pf.cx + pf.r > 0 && pf.cx - pf.r < FOG_TEXTURE_TILE && pf.cy + pf.r > 0 && pf.cy - pf.r < FOG_TEXTURE_TILE,
      ),
  );
})();
const CLOUD_PUFF_FILL: Record<CloudPuffLayer, string> = {
  shadow: "url(#cloudShadowGrad)",
  body: "url(#cloudBodyGrad)",
  highlight: "url(#cloudHighlightGrad)",
};
const INITIAL_VENUE_CENTER_PT = projectLatLngToWorld(VENUE_CENTER);

const NODE_COORDS = new Map<string, { readonly x: number; readonly y: number }>(
  VENUE_POIS.map((poi) => [poi.walkNodeId, projectLatLngToWorld(poi.position)]),
);

function useOptionalAppState(): AppStateContextValue | null {
  try {
    return useAppState();
  } catch {
    return null;
  }
}

function useOptionalRouter() {
  try {
    return useRouter();
  } catch {
    return null;
  }
}

function useOptionalSearchParams(): { readonly poi?: string; readonly emergency?: string } {
  try {
    return useLocalSearchParams<{ poi?: string; emergency?: string }>();
  } catch {
    return {};
  }
}

function poiMatchesFilter(poi: VenuePoi, filter: MapFilterKey): boolean {
  switch (filter) {
    case "scene":
      return poi.category === "stage";
    case "mancare":
      return poi.category === "food";
    case "wc":
      return poi.slug === "wc";
    case "info":
      return poi.slug === "info";
    case "medical":
      return poi.slug === "medical";
  }
}

interface MapScreenProps {
  readonly locale?: Locale;
  readonly themeMode?: ThemeMode;
  /** Current enabled tiers; the route guard redirects when Tier 2 is off. */
  readonly enabledTiers?: readonly number[];
  readonly friends?: readonly FriendLocation[];
  /** Optional override for unlocked 15 m cell count (used in tests). */
  readonly unlockedCells?: number;
  readonly exploredDistanceM?: number;
}

export default function MapScreen({
  locale,
  themeMode,
  enabledTiers,
  friends = [],
  unlockedCells,
  exploredDistanceM,
}: MapScreenProps): React.JSX.Element | null {
  const insets = useSafeAreaInsets();
  const appState = useOptionalAppState();
  const router = useOptionalRouter();
  const searchParams = useOptionalSearchParams();

  const resolvedLocale = locale ?? appState?.locale ?? DEFAULT_LOCALE;
  const resolvedTheme = themeMode ?? appState?.themeMode ?? DEFAULT_THEME_MODE;
  const resolvedTiers = enabledTiers ?? appState?.enabledTiers;
  const isAdmin = isFogBypassedForRole(appState?.ticketClaims.app_role);

  const copy = getMapCopy(resolvedLocale);
  const colors = useMemo(() => getMapLayerColors(resolvedTheme), [resolvedTheme]);
  const styles = useMemo(() => createStyles(colors, insets.bottom), [colors, insets.bottom]);

  const [fogState, setFogState] = useState<MapFogControllerState>(() => loadFogControllerState());
  const stormMode = fogState.overrideMode === "storm_mode";
  const medicalEmergency = fogState.overrideMode === "medical_emergency";

  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(() => {
    if (searchParams.poi) {
      const matched = VENUE_POIS.find((p) => p.slug === searchParams.poi || p.id === searchParams.poi);
      if (matched) return matched.id;
    }
    return "poi-info";
  });
  const [activeFilter, setActiveFilter] = useState<MapFilterKey | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [edgeZoom, setEdgeZoom] = useState<EdgeZoomState>(() => createEdgeZoomState(0));
  const [canvasSize, setCanvasSize] = useState({ width: 390, height: 760 });
  const [panOffset, setPanOffset] = useState({
    x: Math.round(390 / 2 - INITIAL_VENUE_CENTER_PT.x),
    y: Math.round(760 * 0.44 - INITIAL_VENUE_CENTER_PT.y),
  });
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [bottomCardHeight, setBottomCardHeight] = useState(150);

  const panStartRef = useRef(panOffset);
  const panOffsetRef = useRef(panOffset);
  panOffsetRef.current = panOffset;
  const userPositionRef = useRef(fogState.userPosition);
  userPositionRef.current = fogState.userPosition;
  const nowRef = useRef<number>(Date.now());

  useEffect(() => {
    saveFogControllerState(fogState);
  }, [fogState]);

  const zoomScale = useMemo(
    () => 1 + (edgeZoom.detent / (EDGE_ZOOM.detents - 1)) * 1.35,
    [edgeZoom.detent],
  );

  const centerOnPoint = useCallback(
    (worldPt: { readonly x: number; readonly y: number }, scale = zoomScale) => {
      const viewCenterX = canvasSize.width / 2;
      const viewCenterY = canvasSize.height * 0.44;
      const worldCenterX = MAP_WORLD_WIDTH / 2;
      const worldCenterY = MAP_WORLD_HEIGHT / 2;
      const nextX = Math.round(viewCenterX - worldCenterX - (worldPt.x - worldCenterX) * scale);
      const nextY = Math.round(viewCenterY - worldCenterY - (worldPt.y - worldCenterY) * scale);
      setPanOffset({ x: nextX, y: nextY });
    },
    [canvasSize.height, canvasSize.width, zoomScale],
  );

  const handleCanvasLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setCanvasSize({ width, height });
      setPanOffset({
        x: Math.round(width / 2 - INITIAL_VENUE_CENTER_PT.x),
        y: Math.round(height * 0.44 - INITIAL_VENUE_CENTER_PT.y),
      });
    }
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
        onMoveShouldSetPanResponderCapture: (_evt, gesture) =>
          Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6,
        onPanResponderGrant: () => {
          panStartRef.current = panOffsetRef.current;
        },
        onPanResponderMove: (_evt, gesture) => {
          const maxShiftX = Math.round((MAP_WORLD_WIDTH * zoomScale) / 2 + 140);
          const maxShiftY = Math.round((MAP_WORLD_HEIGHT * zoomScale) / 2 + 140);
          const nextX = Math.max(-maxShiftX, Math.min(maxShiftX, panStartRef.current.x + gesture.dx));
          const nextY = Math.max(-maxShiftY, Math.min(maxShiftY, panStartRef.current.y + gesture.dy));
          setPanOffset({ x: Math.round(nextX), y: Math.round(nextY) });
        },
      }),
    [zoomScale],
  );

  // Priority-1 safety check: fail loudly if the Z-order ever buries safety pins.
  const fogRender = resolveFogRender(FOG_TINT_ALPHA.normal, FOG_TINT_ALPHA.storm, stormMode);
  const fogVisibility = resolveMapFogVisibility(fogState, isAdmin);
  useEffect(() => {
    assertSafetyAboveFog({ stormMode, fogTintAlpha: fogRender.tintAlpha });
  }, [stormMode, fogRender.tintAlpha]);

  // Handle incoming deep links (e.g., from Food +1h medical safety review)
  useEffect(() => {
    if (searchParams.emergency === "medical") {
      const medicalPois = VENUE_POIS.filter((p) => p.slug === "medical");
      const nearestMedical = findNearestPoiForPosition(
        userPositionRef.current,
        medicalPois.length > 0 ? medicalPois : VENUE_POIS,
      );
      setFogState((prev) => enterFogOverride(prev, "medical_emergency"));
      setSelectedPoiId(nearestMedical.id);
      centerOnPoint(projectLatLngToWorld(nearestMedical.position));
      return;
    }
    if (searchParams.poi) {
      const matched = VENUE_POIS.find((p) => p.slug === searchParams.poi || p.id === searchParams.poi);
      if (matched) {
        setSelectedPoiId(matched.id);
        centerOnPoint(projectLatLngToWorld(matched.position));
      }
    }
  }, [centerOnPoint, searchParams.emergency, searchParams.poi]);

  // Optional real device Geolocation watch (only when coordinates fall inside Costinești venue)
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation?.watchPosition) {
      return undefined;
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const candidate = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (isInsideVenueBounds(candidate)) {
          setFogState((prev) =>
            moveUserToWorldPoint(prev, projectLatLngToWorld(candidate), isAdmin),
          );
        }
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isAdmin]);

  const guardRedirect = getRouteGuardRedirect("/map", resolvedTiers);

  const effectiveUnlockedCells = unlockedCells ?? fogState.unlockedCellKeys.length;
  const effectiveExploredDistanceM = exploredDistanceM ?? fogState.exploredDistanceM;
  const exploredPct = computeExploredPct(effectiveUnlockedCells);
  const zonesDone = zonesExplored(effectiveUnlockedCells);

  const selectedPoi = VENUE_POIS.find((p) => p.id === selectedPoiId) ?? null;
  const nearestOriginPoi = useMemo(
    () => findNearestPoiForPosition(fogState.userPosition, VENUE_POIS),
    [fogState.userPosition],
  );
  const traseu: Traseu | null = selectedPoiId ? solveTraseu(nearestOriginPoi.id, selectedPoiId) : null;
  const friendPins = visibleFriendPins(friends, nowRef.current);
  const shareUnlocked = canShareFogCard(effectiveUnlockedCells);

  const routeWorldPoints = useMemo(() => {
    if (!traseu || traseu.polyline.length === 0) return [];
    const pts = traseu.polyline.map((coord) => projectLatLngToWorld(coord));
    const first = pts[0];
    if (
      first &&
      Math.hypot(first.x - fogState.userWorldPt.x, first.y - fogState.userWorldPt.y) > 4
    ) {
      return [fogState.userWorldPt, ...pts];
    }
    return pts;
  }, [fogState.userWorldPt, traseu]);

  const traseuSvgPoints = useMemo(
    () => routeWorldPoints.map((pt) => `${pt.x},${pt.y}`).join(" "),
    [routeWorldPoints],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isPoiHighlighted = useCallback(
    (poi: VenuePoi): boolean => {
      if (normalizedQuery && !poi.name.toLowerCase().includes(normalizedQuery) && !poi.slug.includes(normalizedQuery)) {
        return false;
      }
      if (activeFilter && !poiMatchesFilter(poi, activeFilter)) {
        return false;
      }
      return true;
    },
    [activeFilter, normalizedQuery],
  );

  const handleZoom = useCallback((direction: 1 | -1) => {
    setEdgeZoom((state) => {
      const tickTime = Math.max(Date.now(), state.lastTickMs + EDGE_ZOOM.debounceMs);
      return nudgeEdgeZoom(state, direction, tickTime).state;
    });
  }, []);

  const handleRecenter = useCallback(() => {
    setEdgeZoom(createEdgeZoomState(0));
    centerOnPoint(fogState.userWorldPt, 1);
  }, [centerOnPoint, fogState.userWorldPt]);

  const handleSelectPoi = useCallback(
    (poi: VenuePoi) => {
      setSelectedPoiId(poi.id);
      centerOnPoint(projectLatLngToWorld(poi.position));
    },
    [centerOnPoint],
  );

  const handleToggleFilter = useCallback(
    (key: MapFilterKey) => {
      const next = activeFilter === key ? null : key;
      setActiveFilter(next);
      if (next) {
        const firstMatch = VENUE_POIS.find((poi) => poiMatchesFilter(poi, next));
        if (firstMatch) {
          setSelectedPoiId(firstMatch.id);
          centerOnPoint(projectLatLngToWorld(firstMatch.position));
        }
      }
    },
    [activeFilter, centerOnPoint],
  );

  const handleSearchSubmit = useCallback(() => {
    if (!normalizedQuery) return;
    const match = VENUE_POIS.find(
      (poi) => poi.name.toLowerCase().includes(normalizedQuery) || poi.slug.includes(normalizedQuery),
    );
    if (match) {
      setSelectedPoiId(match.id);
      centerOnPoint(projectLatLngToWorld(match.position));
    }
  }, [centerOnPoint, normalizedQuery]);

  const handleShare = useCallback(() => {
    if (!canShareFogCard(effectiveUnlockedCells)) return;
    const card = buildShareCard(effectiveUnlockedCells, effectiveExploredDistanceM, resolvedLocale);
    setShareToast(card.statsLine);
  }, [effectiveUnlockedCells, effectiveExploredDistanceM, resolvedLocale]);

  const handleWalkStep = useCallback(
    (direction: WalkDirection) => {
      setFogState((prev) => {
        const next = stepUserPosition(prev, direction, isAdmin);
        centerOnPoint(next.userWorldPt);
        return next;
      });
    },
    [centerOnPoint, isAdmin],
  );

  const handleToggleStormMode = useCallback(() => {
    if (stormMode) {
      setFogState((prev) => exitFogOverride(prev));
      return;
    }
    setFogState((prev) => enterFogOverride(prev, "storm_mode"));
    setActiveFilter(null);
    setSearchQuery("");
    const nearest = findNearestStormPoint(nearestOriginPoi.id);
    if (nearest) {
      setSelectedPoiId(nearest.poi.id);
      centerOnPoint(projectLatLngToWorld(nearest.poi.position));
      return;
    }
    const exitPois = VENUE_POIS.filter((p) => p.slug === "exit" || p.category === "entrance");
    const nearestExit = findNearestPoiForPosition(
      fogState.userPosition,
      exitPois.length > 0 ? exitPois : VENUE_POIS,
    );
    setSelectedPoiId(nearestExit.id);
    centerOnPoint(projectLatLngToWorld(nearestExit.position));
  }, [centerOnPoint, fogState.userPosition, nearestOriginPoi.id, stormMode]);

  const handleFinishMedicalEmergency = useCallback(() => {
    setFogState((prev) => exitFogOverride(prev));
    router?.replace("/map");
  }, [router]);

  const handleResetFog = useCallback(() => {
    const fresh = createInitialFogControllerState(VENUE_CENTER);
    setFogState(fresh);
    centerOnPoint(fresh.userWorldPt);
  }, [centerOnPoint]);

  const nonSafetyPois = useMemo(() => VENUE_POIS.filter((poi) => !poi.isSafetyPin), []);
  const hasAlertBanner = medicalEmergency || stormMode;

  if (guardRedirect) return null;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Z-0..Z-6 pannable & zoomable map canvas; each child declares its exact SPEC zIndex. */}
      <View style={styles.mapCanvas} onLayout={handleCanvasLayout} {...panResponder.panHandlers}>
        <View
          style={[
            styles.mapWorld,
            {
              transform: [
                { translateX: panOffset.x },
                { translateY: panOffset.y },
                { scale: zoomScale },
              ],
            },
          ]}
        >
          <View
            style={[styles.layer, { zIndex: getLayerZIndex("basemap") }]}
            accessibilityLabel={`MapLibre ${CAMERA_LOCK.androidView}`}
            pointerEvents="none"
          >
            <View style={styles.basemap}>
              <Image
                source={{ uri: NIBIRU_MAP_URI }}
                style={styles.nibiruMapImage}
                contentFit="cover"
                accessibilityLabel="Harta Nibiru 2026"
              />
            </View>
          </View>

          <View style={[styles.layer, { zIndex: getLayerZIndex("zonePolygons") }]} pointerEvents="none" />

          <View style={[styles.layer, { zIndex: getLayerZIndex("traseuRoute") }]} pointerEvents="none">
            <Svg width={MAP_WORLD_WIDTH} height={MAP_WORLD_HEIGHT}>
              {VENUE_WALK_EDGES.map((edge) => {
                const a = NODE_COORDS.get(edge.fromNodeId);
                const b = NODE_COORDS.get(edge.toNodeId);
                if (!a || !b) return null;
                return (
                  <Line
                    key={edge.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={withAlpha(colors.controlMutedInk, 0.35)}
                    strokeWidth={2}
                  />
                );
              })}
              {traseuSvgPoints ? (
                <Polyline
                  points={traseuSvgPoints}
                  fill="none"
                  stroke={stormMode ? colors.stormShelter : colors.routeLine}
                  strokeWidth={stormMode ? 5 : 4}
                  strokeDasharray="6 6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
            </Svg>
          </View>

          {/* Z-3: Feathered Fog-of-War layer (covered by default for attendees, 0 for Admin / Emergency / Storm). */}
          <View
            style={[
              styles.layer,
              {
                zIndex: getLayerZIndex("fogMist"),
              },
            ]}
            pointerEvents="none"
          >
            {fogVisibility.fogVisible ? (
              <Svg width={MAP_WORLD_WIDTH} height={MAP_WORLD_HEIGHT}>
                <Defs>
                  <RadialGradient id="fogRevealGrad" cx="50%" cy="50%" r="50%">
                    <Stop offset="0%" stopColor="black" stopOpacity="1" />
                    <Stop offset="62%" stopColor="black" stopOpacity="0.92" />
                    <Stop offset="100%" stopColor="black" stopOpacity="0" />
                  </RadialGradient>
                  <Mask id="fogOfWarMask">
                    <Rect x={0} y={0} width={MAP_WORLD_WIDTH} height={MAP_WORLD_HEIGHT} fill="white" />
                    {fogState.revealedPoints.map((pt, index) => (
                      <Circle
                        key={`${index}-${pt.x}-${pt.y}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={FOG_VISUAL_CONSTANTS.revealRadiusPx}
                        fill="url(#fogRevealGrad)"
                      />
                    ))}
                    <Circle
                      cx={fogState.userWorldPt.x}
                      cy={fogState.userWorldPt.y}
                      r={FOG_VISUAL_CONSTANTS.userHaloRadiusPx}
                      fill="url(#fogRevealGrad)"
                    />
                  </Mask>
                  <RadialGradient id="cloudShadowGrad" cx="50%" cy="50%" r="50%">
                    <Stop offset="0%" stopColor={colors.fogShade} stopOpacity="0.55" />
                    <Stop offset="100%" stopColor={colors.fogShade} stopOpacity="0" />
                  </RadialGradient>
                  <RadialGradient id="cloudBodyGrad" cx="50%" cy="50%" r="50%">
                    <Stop offset="0%" stopColor={colors.fogWisp} stopOpacity="0.2" />
                    <Stop offset="70%" stopColor={colors.fogWisp} stopOpacity="0.14" />
                    <Stop offset="100%" stopColor={colors.fogWisp} stopOpacity="0" />
                  </RadialGradient>
                  <RadialGradient id="cloudHighlightGrad" cx="50%" cy="50%" r="50%">
                    <Stop offset="0%" stopColor={colors.fogWisp} stopOpacity="0.16" />
                    <Stop offset="100%" stopColor={colors.fogWisp} stopOpacity="0" />
                  </RadialGradient>
                  <Pattern
                    id="fogTexture"
                    patternUnits="userSpaceOnUse"
                    width={FOG_TEXTURE_TILE}
                    height={FOG_TEXTURE_TILE}
                  >
                    {FOG_TEXTURE.map((puff, i) => (
                      <Circle key={i} cx={puff.cx} cy={puff.cy} r={puff.r} fill={CLOUD_PUFF_FILL[puff.layer]} />
                    ))}
                  </Pattern>
                </Defs>
                <Rect
                  x={0}
                  y={0}
                  width={MAP_WORLD_WIDTH}
                  height={MAP_WORLD_HEIGHT}
                  fill={colors.fogTint}
                  fillOpacity={fogVisibility.opacity}
                  mask="url(#fogOfWarMask)"
                />
                <Rect
                  x={0}
                  y={0}
                  width={MAP_WORLD_WIDTH}
                  height={MAP_WORLD_HEIGHT}
                  fill="url(#fogTexture)"
                  mask="url(#fogOfWarMask)"
                />
              </Svg>
            ) : null}
          </View>

          {/* Z-4: Waypoints (venue POIs, friend pins) + active route highlight stay clearly visible above fog. */}
          <View style={[styles.layer, { zIndex: getLayerZIndex("friendPins") }]} pointerEvents="box-none">
            {fogVisibility.fogVisible && traseuSvgPoints ? (
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <Svg width={MAP_WORLD_WIDTH} height={MAP_WORLD_HEIGHT}>
                  <Polyline
                    points={traseuSvgPoints}
                    fill="none"
                    stroke={withAlpha(colors.routeLine, 0.88)}
                    strokeWidth={3.5}
                    strokeDasharray="6 6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
            ) : null}

            {nonSafetyPois.map((poi) => {
              const pt = projectLatLngToWorld(poi.position);
              const kind = resolvePoiWaypointKind(poi);
              const pinColor = resolveWaypointColor(kind, colors);
              const iconColor = resolveWaypointIconColor(kind, colors);
              return (
                <WaypointPinMarker
                  key={poi.id}
                  poi={poi}
                  kind={kind}
                  point={pt}
                  color={pinColor}
                  iconColor={iconColor}
                  haloColor={colors.safetyHalo}
                  ringColor={colors.controlInk}
                  calloutBg={colors.controlSurface}
                  calloutText={colors.controlInk}
                  isSelected={poi.id === selectedPoiId}
                  dimmed={!isPoiHighlighted(poi)}
                  isSafety={false}
                  onPress={() => handleSelectPoi(poi)}
                />
              );
            })}
            {friendPins.map((pin) => {
              const pt = projectLatLngToWorld({ lat: pin.lat, lng: pin.lng });
              return (
                <View key={pin.userId} style={[styles.friendPin, { left: pt.x - 14, top: pt.y - 14 }]}>
                  <Text style={styles.friendInitials}>{pin.initials}</Text>
                </View>
              );
            })}
          </View>

          {/* Z-5: safety & utility pins, STRICTLY above the Z-3 fog. */}
          <View
            style={[styles.layer, { zIndex: getLayerZIndex("safetyPins") }]}
            pointerEvents="box-none"
          >
            {SAFETY_POIS.map((poi) => {
              const pt = projectLatLngToWorld(poi.position);
              const kind = resolvePoiWaypointKind(poi);
              const pinColor = resolveWaypointColor(kind, colors);
              const iconColor = resolveWaypointIconColor(kind, colors);
              return (
                <WaypointPinMarker
                  key={poi.id}
                  poi={poi}
                  kind={kind}
                  point={pt}
                  color={pinColor}
                  iconColor={iconColor}
                  haloColor={colors.safetyHalo}
                  ringColor={colors.controlInk}
                  calloutBg={colors.controlSurface}
                  calloutText={colors.controlInk}
                  isSelected={poi.id === selectedPoiId}
                  dimmed={!isPoiHighlighted(poi)}
                  isSafety
                  onPress={() => handleSelectPoi(poi)}
                />
              );
            })}
          </View>

          <View style={[styles.layer, { zIndex: getLayerZIndex("userBeacon") }]} pointerEvents="none">
            <View
              style={[
                styles.userBeacon,
                { left: fogState.userWorldPt.x - 9, top: fogState.userWorldPt.y - 9 },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Z-7: floating controls above everything. */}
      <View
        style={[styles.layer, styles.controls, { zIndex: getLayerZIndex("floatingControls") }]}
        pointerEvents="box-none"
      >
        <View style={styles.topRow}>
          <View style={styles.titleCluster}>
            <Text style={styles.title}>{copy.title}</Text>
            {isAdmin ? (
              <View style={styles.adminBadge} testID="map-admin-no-fog-badge">
                <Text style={styles.adminBadgeText}>{copy.adminNoFogBadge}</Text>
              </View>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.friendsButton}
            onPress={() => router?.push("/friends")}
            style={styles.friendsButtonPill}
          >
            <Text style={styles.friendsButton}>{copy.friendsButton}</Text>
          </Pressable>
        </View>

        <TextInput
          style={styles.search}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={handleSearchSubmit}
          returnKeyType="search"
          placeholder={copy.searchPlaceholder}
          placeholderTextColor={colors.controlMutedInk}
          editable
        />

        <View style={styles.filterRow}>
          {(Object.keys(copy.filters) as Array<keyof typeof copy.filters>).map((key) => {
            const active = activeFilter === key;
            const kind = filterKeyToWaypointKind(key);
            const chipColor = resolveWaypointColor(kind, colors);
            const iconColor = resolveWaypointIconColor(kind, colors);
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => handleToggleFilter(key)}
                style={[
                  styles.filterChip,
                  active
                    ? { backgroundColor: chipColor, borderColor: chipColor }
                    : { borderColor: withAlpha(chipColor, 0.45) },
                ]}
              >
                <View
                  style={[
                    styles.filterIconBadge,
                    {
                      backgroundColor: active ? withAlpha(iconColor, 0.2) : chipColor,
                    },
                  ]}
                >
                  <WaypointGlyph kind={kind} color={iconColor} size={12} />
                </View>
                <Text
                  style={[
                    styles.filterChipText,
                    active ? { color: iconColor } : null,
                  ]}
                >
                  {copy.filters[key]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {medicalEmergency ? (
          <View
            style={styles.emergencyBanner}
            accessibilityRole="alert"
            testID="map-medical-emergency-banner"
          >
            <Text style={styles.emergencyBannerText}>{copy.medicalEmergencyBanner}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={handleFinishMedicalEmergency}
              style={styles.emergencyFinishBtn}
              testID="map-finish-emergency-btn"
            >
              <Text style={styles.emergencyFinishText}>{copy.finishEmergencyButton}</Text>
            </Pressable>
          </View>
        ) : stormMode ? (
          <View style={styles.stormBanner} accessibilityRole="alert" testID="map-storm-banner">
            <Text style={styles.stormBannerText}>
              {copy.stormFogClearedBanner}
              {selectedPoi && traseu
                ? ` → ${selectedPoi.name} (${formatTraseuSummary(traseu, resolvedLocale)})`
                : ""}
            </Text>
          </View>
        ) : null}

        {/* Bottom-left manual walk arrows for live Fog-of-War exploration. */}
        <View
          style={[styles.walkDpad, { bottom: Math.max(insets.bottom, 12) + 78 + bottomCardHeight + 8 }]}
          testID="map-walk-dpad"
        >
          <Pressable
            style={styles.walkBtn}
            accessibilityRole="button"
            accessibilityLabel="Walk north"
            hitSlop={6}
            onPress={() => handleWalkStep("up")}
          >
            <Text style={styles.walkBtnLabel}>▲</Text>
          </Pressable>
          <View style={styles.walkMiddleRow}>
            <Pressable
              style={styles.walkBtn}
              accessibilityRole="button"
              accessibilityLabel="Walk west"
              hitSlop={6}
              onPress={() => handleWalkStep("left")}
            >
              <Text style={styles.walkBtnLabel}>◀</Text>
            </Pressable>
            <View style={styles.walkBtn} />
            <Pressable
              style={styles.walkBtn}
              accessibilityRole="button"
              accessibilityLabel="Walk east"
              hitSlop={6}
              onPress={() => handleWalkStep("right")}
            >
              <Text style={styles.walkBtnLabel}>▶</Text>
            </Pressable>
          </View>
          <Pressable
            style={styles.walkBtn}
            accessibilityRole="button"
            accessibilityLabel="Walk south"
            hitSlop={6}
            onPress={() => handleWalkStep("down")}
          >
            <Text style={styles.walkBtnLabel}>▼</Text>
          </Pressable>
        </View>

        <View style={[styles.rightRail, hasAlertBanner ? styles.railBelowBanner : null]}>
          <Pressable
            style={styles.stepperButton}
            accessibilityRole="button"
            accessibilityLabel={copy.zoomIn}
            onPress={() => handleZoom(1)}
          >
            <Text style={styles.stepperLabel}>+</Text>
          </Pressable>
          <Pressable
            style={styles.stepperButton}
            accessibilityRole="button"
            accessibilityLabel={copy.zoomOut}
            onPress={() => handleZoom(-1)}
          >
            <Text style={styles.stepperLabel}>−</Text>
          </Pressable>
          <Pressable
            style={styles.recenterButton}
            accessibilityRole="button"
            accessibilityLabel="Reset view"
            onPress={handleRecenter}
          >
            <Text style={styles.recenterLabel}>⌖</Text>
          </Pressable>
          <Text style={styles.zoomReadout}>z{detentToZoom(edgeZoom.detent).toFixed(1)}</Text>
        </View>

        <View
          style={styles.bottomCard}
          onLayout={(e) => setBottomCardHeight(Math.round(e.nativeEvent.layout.height))}
        >
          <View style={styles.bottomTopRow}>
            <Text style={styles.exploredText}>
              {formatExploredLabel(copy, exploredPct, zonesDone, 8)}
            </Text>
            {selectedPoi ? (() => {
              const kind = resolvePoiWaypointKind(selectedPoi);
              const badgeColor = resolveWaypointColor(kind, colors);
              const iconColor = resolveWaypointIconColor(kind, colors);
              return (
                <View style={[styles.selectedPoiBadgeWrap, { backgroundColor: badgeColor }]}>
                  <WaypointGlyph kind={kind} color={iconColor} size={13} />
                  <Text style={[styles.selectedPoiBadgeText, { color: iconColor }]}>
                    {selectedPoi.name}
                  </Text>
                </View>
              );
            })() : null}
          </View>
          {traseu ? (
            <Text style={styles.traseuSummary}>
              {formatTraseuSummary(traseu, resolvedLocale)} · {copy.traseuPill}
              {selectedPoi ? ` → ${selectedPoi.name}` : ""}
            </Text>
          ) : null}
          {shareToast ? <Text style={styles.shareToast}>{shareToast}</Text> : null}
          <View style={styles.bottomActionsRow}>
            {!isAdmin && fogState.overrideMode === "none" ? (
              <Pressable
                style={styles.resetFogBtn}
                accessibilityRole="button"
                onPress={handleResetFog}
                testID="map-reset-fog-btn"
              >
                <Text style={styles.resetFogText} numberOfLines={1}>
                  {copy.resetFogButton}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              style={[
                styles.shareButton,
                styles.bottomActionHalf,
                shareUnlocked ? null : styles.shareButtonLocked,
              ]}
              disabled={!shareUnlocked}
              onPress={handleShare}
            >
              <Text
                style={[
                  styles.shareButtonText,
                  shareUnlocked ? null : styles.shareButtonLockedText,
                ]}
                numberOfLines={1}
              >
                {shareUnlocked ? copy.shareCardButton : copy.shareCardLocked}
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.stormToggle,
                styles.bottomActionHalf,
                stormMode ? styles.stormToggleActive : null,
              ]}
              onPress={handleToggleStormMode}
              testID="map-storm-toggle-btn"
            >
              <Text
                style={[
                  styles.stormToggleText,
                  stormMode ? styles.stormToggleActiveText : null,
                ]}
                numberOfLines={1}
              >
                {stormMode ? copy.stormToggleOn : copy.stormToggleOff}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: MapLayerColors, bottomInset: number) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.ground,
    },
    mapCanvas: {
      ...StyleSheet.absoluteFill,
      overflow: "hidden",
    },
    mapWorld: {
      width: MAP_WORLD_WIDTH,
      height: MAP_WORLD_HEIGHT,
      position: "relative",
    },
    layer: {
      ...StyleSheet.absoluteFill,
    },
    basemap: {
      flex: 1,
      backgroundColor: colors.ground,
    },
    nibiruMapImage: {
      width: MAP_WORLD_WIDTH,
      height: MAP_WORLD_HEIGHT,
    },
    friendPin: {
      position: "absolute",
      minWidth: 28,
      height: 28,
      borderRadius: 14,
      paddingHorizontal: 6,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.friendAm,
    },
    friendInitials: {
      color: colors.pinInk,
      fontSize: 12,
      fontWeight: "700",
    },
    userBeacon: {
      position: "absolute",
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.userBeacon,
      borderWidth: 3,
      borderColor: colors.safetyHalo,
    },
    controls: {
      paddingHorizontal: 14,
      paddingTop: 10,
      gap: 8,
    },
    topRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    titleCluster: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    title: {
      fontSize: 24,
      fontWeight: "800",
      color: colors.controlInk,
      backgroundColor: withAlpha(colors.controlSurface, 0.9),
      paddingHorizontal: 10,
      paddingVertical: 2,
      borderRadius: 10,
    },
    adminBadge: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: colors.pinWc,
    },
    adminBadgeText: {
      fontSize: 11,
      fontWeight: "800",
      color: colors.darkInk,
    },
    friendsButtonPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
    },
    friendsButton: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.accentText,
    },
    search: {
      height: 40,
      borderRadius: 12,
      paddingHorizontal: 14,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
      color: colors.controlInk,
    },
    filterRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    filterChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingLeft: 6,
      paddingRight: 11,
      paddingVertical: 5,
      borderRadius: 16,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
    },
    filterIconBadge: {
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    filterChipText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.controlInk,
    },
    stormBanner: {
      minHeight: 44,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      justifyContent: "center",
      backgroundColor: colors.stormBanner,
    },
    stormBannerText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.darkInk,
    },
    emergencyBanner: {
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
      gap: 8,
      backgroundColor: colors.pinMedical,
    },
    emergencyBannerText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.pinInk,
    },
    emergencyFinishBtn: {
      alignSelf: "flex-start",
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.pinInk,
    },
    emergencyFinishText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.pinMedical,
    },
    railBelowBanner: {
      top: 256,
    },
    walkDpad: {
      position: "absolute",
      left: 14,
      alignItems: "center",
      gap: 2,
    },
    walkMiddleRow: {
      flexDirection: "row",
      gap: 2,
    },
    walkBtn: {
      width: 30,
      height: 30,
      alignItems: "center",
      justifyContent: "center",
    },
    walkBtnLabel: {
      fontSize: 22,
      lineHeight: 26,
      color: colors.pinInk,
      textShadowColor: withAlpha(colors.fogTint, 0.9),
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    rightRail: {
      position: "absolute",
      right: 14,
      top: 196,
      width: 42,
      alignItems: "center",
      gap: 6,
    },
    stepperButton: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
    },
    stepperLabel: {
      fontSize: 20,
      fontWeight: "800",
      color: colors.controlInk,
    },
    recenterButton: {
      width: 40,
      height: 32,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
    },
    recenterLabel: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.accentText,
    },
    zoomReadout: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.controlInk,
      backgroundColor: withAlpha(colors.controlSurface, 0.92),
      paddingHorizontal: 5,
      paddingVertical: 2,
      borderRadius: 6,
      fontVariant: ["tabular-nums"],
    },
    bottomCard: {
      marginTop: "auto",
      marginBottom: Math.max(bottomInset, 12) + 78,
      borderRadius: 16,
      padding: 12,
      gap: 6,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
    },
    bottomTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    exploredText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.controlInk,
      fontVariant: ["tabular-nums"],
    },
    selectedPoiBadgeWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
    },
    selectedPoiBadgeText: {
      fontSize: 12,
      fontWeight: "800",
    },
    traseuSummary: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.accentText,
      fontVariant: ["tabular-nums"],
    },
    shareToast: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.pinWc,
    },
    bottomActionsRow: {
      flexDirection: "row",
      gap: 6,
    },
    bottomActionHalf: {
      flex: 1,
    },
    resetFogBtn: {
      height: 38,
      borderRadius: 12,
      paddingHorizontal: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.ground,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    resetFogText: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.controlInk,
    },
    shareButton: {
      height: 38,
      borderRadius: 12,
      paddingHorizontal: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.pinStage,
    },
    shareButtonLocked: {
      backgroundColor: withAlpha(colors.controlMutedInk, 0.32),
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
    },
    shareButtonText: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.pinInk,
    },
    shareButtonLockedText: {
      color: colors.controlInk,
    },
    stormToggle: {
      height: 38,
      borderRadius: 12,
      paddingHorizontal: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
    },
    stormToggleActive: {
      backgroundColor: colors.stormBanner,
      borderColor: colors.stormBanner,
    },
    stormToggleText: {
      fontSize: 11,
      fontWeight: "600",
      color: colors.controlInk,
    },
    stormToggleActiveText: {
      fontWeight: "700",
      color: colors.darkInk,
    },
  });
}

/** Re-exported so the layout and simulator gate can read the demo flag. */
export { DEMO_SIMULATOR_ENABLED, MAP_LAYERS, VENUE_POIS, EDGE_ZOOM, VENUE_CENTER };
