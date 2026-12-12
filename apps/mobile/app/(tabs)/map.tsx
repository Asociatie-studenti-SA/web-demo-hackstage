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
  assertSafetyAboveFog,
  buildShareCard,
  canShareFogCard,
  computeExploredPct,
  createEdgeZoomState,
  createInitialFogControllerState,
  detentToZoom,
  enterFogOverride,
  exitFogOverride,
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
  const [walkingRoute, setWalkingRoute] = useState(false);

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

  // Smooth step-by-step simulated walk along the active route
  useEffect(() => {
    if (!walkingRoute || routeWorldPoints.length < 2) {
      if (walkingRoute) setWalkingRoute(false);
      return undefined;
    }
    const timer = setInterval(() => {
      setFogState((prev) => {
        const target = routeWorldPoints.find(
          (pt) => Math.hypot(pt.x - prev.userWorldPt.x, pt.y - prev.userWorldPt.y) > 8,
        );
        if (!target) {
          setWalkingRoute(false);
          return prev;
        }
        const dx = target.x - prev.userWorldPt.x;
        const dy = target.y - prev.userWorldPt.y;
        const dist = Math.hypot(dx, dy);
        const step = FOG_VISUAL_CONSTANTS.walkStepWorldPx;
        const nextPt =
          dist <= step
            ? target
            : {
                x: prev.userWorldPt.x + (dx / dist) * step,
                y: prev.userWorldPt.y + (dy / dist) * step,
              };
        return moveUserToWorldPoint(prev, nextPt, isAdmin);
      });
    }, 320);
    return () => clearInterval(timer);
  }, [isAdmin, routeWorldPoints, walkingRoute]);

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
      setWalkingRoute(false);
      setFogState((prev) => {
        const next = stepUserPosition(prev, direction, isAdmin);
        centerOnPoint(next.userWorldPt);
        return next;
      });
    },
    [centerOnPoint, isAdmin],
  );

  const handleToggleStormMode = useCallback(() => {
    setWalkingRoute(false);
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
    setWalkingRoute(false);
    setFogState((prev) => exitFogOverride(prev));
    router?.replace("/map");
  }, [router]);

  const handleResetFog = useCallback(() => {
    setWalkingRoute(false);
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
              const isSelected = poi.id === selectedPoiId;
              const matches = isPoiHighlighted(poi);
              return (
                <Pressable
                  key={poi.id}
                  accessibilityRole="button"
                  accessibilityLabel={poi.name}
                  onPress={() => handleSelectPoi(poi)}
                  style={[
                    styles.venuePin,
                    {
                      left: pt.x - 46,
                      top: pt.y - 16,
                      backgroundColor: poi.category === "food" ? colors.pinFood : colors.pinStage,
                      opacity: matches ? 1 : 0.36,
                    },
                    isSelected ? styles.selectedPinRing : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.safetyPinLabel,
                      { color: pinTextColor(poi, colors, resolvedTheme) },
                    ]}
                    numberOfLines={1}
                  >
                    {poi.name}
                  </Text>
                </Pressable>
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
              return (
                <SafetyPin
                  key={poi.id}
                  poi={poi}
                  point={pt}
                  color={safetyColor(poi, colors)}
                  textColor={pinTextColor(poi, colors, resolvedTheme)}
                  isSelected={poi.id === selectedPoiId}
                  dimmed={!isPoiHighlighted(poi)}
                  styles={styles}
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
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => handleToggleFilter(key)}
                style={[styles.filterChip, active ? styles.filterChipActive : null]}
              >
                <Text style={[styles.filterChipText, active ? styles.filterChipTextActive : null]}>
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

        {/* Left Walk D-Pad for live Fog-of-War exploration in Web Demo */}
        <View
          style={[styles.leftWalkRail, hasAlertBanner ? styles.railBelowBanner : null]}
          testID="map-walk-dpad"
        >
          <Text style={styles.walkLabel}>{copy.walkControlsLabel}</Text>
          <Pressable
            style={styles.walkBtn}
            accessibilityRole="button"
            accessibilityLabel="Walk north"
            onPress={() => handleWalkStep("up")}
          >
            <Text style={styles.walkBtnLabel}>↑</Text>
          </Pressable>
          <View style={styles.walkMiddleRow}>
            <Pressable
              style={styles.walkBtn}
              accessibilityRole="button"
              accessibilityLabel="Walk west"
              onPress={() => handleWalkStep("left")}
            >
              <Text style={styles.walkBtnLabel}>←</Text>
            </Pressable>
            <Pressable
              style={styles.walkBtn}
              accessibilityRole="button"
              accessibilityLabel="Walk east"
              onPress={() => handleWalkStep("right")}
            >
              <Text style={styles.walkBtnLabel}>→</Text>
            </Pressable>
          </View>
          <Pressable
            style={styles.walkBtn}
            accessibilityRole="button"
            accessibilityLabel="Walk south"
            onPress={() => handleWalkStep("down")}
          >
            <Text style={styles.walkBtnLabel}>↓</Text>
          </Pressable>
          {!isAdmin && fogState.overrideMode === "none" ? (
            <Pressable
              style={styles.resetFogBtn}
              accessibilityRole="button"
              onPress={handleResetFog}
              testID="map-reset-fog-btn"
            >
              <Text style={styles.resetFogText}>{copy.resetFogButton}</Text>
            </Pressable>
          ) : null}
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

        <View style={styles.bottomCard}>
          <View style={styles.bottomTopRow}>
            <Text style={styles.exploredText}>
              {formatExploredLabel(copy, exploredPct, zonesDone, 8)}
            </Text>
            {selectedPoi ? (
              <Text style={styles.selectedPoiBadge}>{selectedPoi.name}</Text>
            ) : null}
          </View>
          {traseu ? (
            <Text style={styles.traseuSummary}>
              {formatTraseuSummary(traseu, resolvedLocale)} · {copy.traseuPill}
              {selectedPoi ? ` → ${selectedPoi.name}` : ""}
            </Text>
          ) : null}
          {shareToast ? <Text style={styles.shareToast}>{shareToast}</Text> : null}
          <View style={styles.bottomActionsRow}>
            <Pressable
              style={[
                styles.walkRouteBtn,
                walkingRoute ? styles.walkRouteBtnActive : null,
                routeWorldPoints.length < 2 ? styles.walkRouteBtnDisabled : null,
              ]}
              onPress={() => setWalkingRoute((prev) => !prev)}
              disabled={routeWorldPoints.length < 2}
              testID="map-walk-route-btn"
            >
              <Text style={[styles.walkRouteText, walkingRoute ? styles.walkRouteTextActive : null]} numberOfLines={1}>
                {walkingRoute ? copy.stopWalkButton : copy.walkAlongRouteButton}
              </Text>
            </Pressable>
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

interface SafetyPinProps {
  readonly poi: VenuePoi;
  readonly point: { readonly x: number; readonly y: number };
  readonly color: string;
  readonly textColor: string;
  readonly isSelected: boolean;
  readonly dimmed: boolean;
  readonly styles: ReturnType<typeof createStyles>;
  readonly onPress: () => void;
}

function SafetyPin({
  poi,
  point,
  color,
  textColor,
  isSelected,
  dimmed,
  styles,
  onPress,
}: SafetyPinProps): React.JSX.Element {
  return (
    <Pressable
      style={[
        styles.safetyPin,
        {
          left: point.x - 32,
          top: point.y - 16,
          backgroundColor: color,
          opacity: dimmed ? 0.36 : 1,
        },
        isSelected ? styles.selectedPinRing : null,
      ]}
      accessibilityRole="button"
      accessibilityLabel={poi.name}
      onPress={onPress}
    >
      <Text style={[styles.safetyPinLabel, { color: textColor }]}>{poi.name}</Text>
    </Pressable>
  );
}

function pinTextColor(poi: VenuePoi, colors: MapLayerColors, themeMode: ThemeMode): string {
  if (poi.slug === "exit") return colors.darkInk;
  if (poi.slug === "wc" && themeMode === "sunlight_hbm") return colors.darkInk;
  if (poi.category === "food" && themeMode !== "light_plum") return colors.darkInk;
  return colors.pinInk;
}

function safetyColor(poi: VenuePoi, colors: MapLayerColors): string {
  switch (poi.slug) {
    case "medical":
      return colors.pinMedical;
    case "wc":
      return colors.pinWc;
    case "info":
      return colors.pinInfo;
    case "water":
      return colors.pinWater;
    default:
      return colors.pinExit;
  }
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
    venuePin: {
      position: "absolute",
      minWidth: 84,
      height: 30,
      borderRadius: 10,
      paddingHorizontal: 8,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1.5,
      borderColor: colors.safetyHalo,
    },
    safetyPin: {
      position: "absolute",
      minWidth: 64,
      height: 32,
      borderRadius: 10,
      paddingHorizontal: 8,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: colors.safetyHalo,
    },
    selectedPinRing: {
      borderWidth: 3,
      borderColor: colors.controlInk,
      transform: [{ scale: 1.08 }],
    },
    safetyPinLabel: {
      color: colors.pinInk,
      fontSize: 11,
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
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlInputBorder,
    },
    filterChipActive: {
      backgroundColor: colors.routeLine,
      borderColor: colors.routeLine,
    },
    filterChipText: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.controlInk,
    },
    filterChipTextActive: {
      color: colors.pinInk,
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
    leftWalkRail: {
      position: "absolute",
      left: 14,
      top: 196,
      alignItems: "center",
      gap: 4,
      padding: 6,
      borderRadius: 14,
      backgroundColor: withAlpha(colors.controlSurface, 0.92),
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    walkLabel: {
      fontSize: 10,
      fontWeight: "700",
      color: colors.controlMutedInk,
    },
    walkMiddleRow: {
      flexDirection: "row",
      gap: 4,
    },
    walkBtn: {
      width: 28,
      height: 28,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.ground,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    walkBtnLabel: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.controlInk,
    },
    resetFogBtn: {
      marginTop: 4,
      paddingHorizontal: 6,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: colors.ground,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    resetFogText: {
      fontSize: 9,
      fontWeight: "700",
      color: colors.controlMutedInk,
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
    selectedPoiBadge: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.pinInk,
      backgroundColor: colors.routeLine,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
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
    walkRouteBtn: {
      height: 38,
      borderRadius: 12,
      paddingHorizontal: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.ground,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    walkRouteBtnActive: {
      backgroundColor: colors.routeLine,
      borderColor: colors.routeLine,
    },
    walkRouteBtnDisabled: {
      opacity: 0.48,
    },
    walkRouteText: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.controlInk,
    },
    walkRouteTextActive: {
      color: colors.pinInk,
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
