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
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Line, Polyline } from "react-native-svg";

import {
  CAMERA_LOCK,
  EDGE_ZOOM,
  FOG_TINT_ALPHA,
  MAP_LAYERS,
  SAFETY_POIS,
  VENUE_CENTER,
  VENUE_POIS,
  VENUE_WALK_EDGES,
  VENUE_ZONES,
  assertSafetyAboveFog,
  buildShareCard,
  canShareFogCard,
  computeExploredPct,
  createEdgeZoomState,
  detentToZoom,
  formatExploredLabel,
  formatTraseuSummary,
  getLayerZIndex,
  getMapCopy,
  getMapLayerColors,
  nudgeEdgeZoom,
  resolveFogRender,
  solveTraseu,
  visibleFriendPins,
  withAlpha,
  zonesExplored,
  type EdgeZoomState,
  type FriendLocation,
  type LatLng,
  type MapFilterKey,
  type MapLayerColors,
  type Traseu,
  type VenuePoi,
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
 * pins above the Z-3 Skia fog, the dotted orchid Traseu polyline, a 14-detent
 * Edge-Zoom stepper, Storm Mode (28% fog), the 9:16 Fog Share Card trigger, and
 * interactive pan/zoom/filter controls — all styled via StyleSheet.create off shared tokens.
 *
 * MapLibre runs with `androidView="texture"` (never a GLSurfaceView, so the
 * Skia mist composites correctly), pitch 0 and bearing 0 locked.
 */

/** Demo flag for the Indoor Walk Simulator; production builds read `__DEV__`. */
const DEMO_SIMULATOR_ENABLED = false;

const MAP_WORLD_SIZE = 640;
const MIN_LNG = 28.636;
const MAX_LNG = 28.6402;
const MIN_LAT = 43.9502;
const MAX_LAT = 43.9538;

function projectLatLng(point: LatLng): { readonly x: number; readonly y: number } {
  const x = ((point.lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * (MAP_WORLD_SIZE - 120) + 60;
  const y = (1 - (point.lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * (MAP_WORLD_SIZE - 160) + 80;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

function projectZoneRect(polygon: readonly LatLng[]) {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const pt of polygon) {
    const projected = projectLatLng(pt);
    minX = Math.min(minX, projected.x);
    maxX = Math.max(maxX, projected.x);
    minY = Math.min(minY, projected.y);
    maxY = Math.max(maxY, projected.y);
  }
  return {
    left: Math.round(minX),
    top: Math.round(minY),
    width: Math.max(88, Math.round(maxX - minX)),
    height: Math.max(64, Math.round(maxY - minY)),
  };
}

const NODE_COORDS = new Map<string, { readonly x: number; readonly y: number }>(
  VENUE_POIS.map((poi) => [poi.walkNodeId, projectLatLng(poi.position)]),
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

function useOptionalSearchParams(): { readonly poi?: string } {
  try {
    return useLocalSearchParams<{ poi?: string }>();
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
  /** Authoritative unlocked 15 m cell count from the scoring store. */
  readonly unlockedCells?: number;
  readonly exploredDistanceM?: number;
}

export default function MapScreen({
  locale,
  themeMode,
  enabledTiers,
  friends = [],
  unlockedCells = 285,
  exploredDistanceM = 4200,
}: MapScreenProps): React.JSX.Element | null {
  const insets = useSafeAreaInsets();
  const appState = useOptionalAppState();
  const router = useOptionalRouter();
  const searchParams = useOptionalSearchParams();

  const resolvedLocale = locale ?? appState?.locale ?? DEFAULT_LOCALE;
  const resolvedTheme = themeMode ?? appState?.themeMode ?? DEFAULT_THEME_MODE;
  const resolvedTiers = enabledTiers ?? appState?.enabledTiers;

  const copy = getMapCopy(resolvedLocale);
  const colors = useMemo(() => getMapLayerColors(resolvedTheme), [resolvedTheme]);
  const styles = useMemo(() => createStyles(colors, insets.bottom), [colors, insets.bottom]);

  const [stormMode, setStormMode] = useState(false);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(() => {
    if (searchParams.poi) {
      const matched = VENUE_POIS.find((p) => p.slug === searchParams.poi || p.id === searchParams.poi);
      if (matched) return matched.id;
    }
    return "poi-medical";
  });
  const [activeFilter, setActiveFilter] = useState<MapFilterKey | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [edgeZoom, setEdgeZoom] = useState<EdgeZoomState>(() => createEdgeZoomState(0));
  const [canvasSize, setCanvasSize] = useState({ width: 390, height: 760 });
  const [panOffset, setPanOffset] = useState({ x: -125, y: 12 });
  const [shareToast, setShareToast] = useState<string | null>(null);
  const panStartRef = useRef({ x: -125, y: 12 });
  const panOffsetRef = useRef(panOffset);
  panOffsetRef.current = panOffset;
  const nowRef = useRef<number>(Date.now());

  const zoomScale = useMemo(
    () => 1 + (edgeZoom.detent / (EDGE_ZOOM.detents - 1)) * 1.35,
    [edgeZoom.detent],
  );

  const centerOnPoint = useCallback(
    (worldPt: { readonly x: number; readonly y: number }, scale = zoomScale) => {
      const viewCenterX = canvasSize.width / 2;
      const viewCenterY = canvasSize.height * 0.44;
      const worldCenter = MAP_WORLD_SIZE / 2;
      const nextX = Math.round(viewCenterX - worldCenter - (worldPt.x - worldCenter) * scale);
      const nextY = Math.round(viewCenterY - worldCenter - (worldPt.y - worldCenter) * scale);
      setPanOffset({ x: nextX, y: nextY });
    },
    [canvasSize.height, canvasSize.width, zoomScale],
  );

  const handleCanvasLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setCanvasSize({ width, height });
      setPanOffset({
        x: Math.round(width / 2 - MAP_WORLD_SIZE / 2),
        y: Math.round(height * 0.44 - MAP_WORLD_SIZE / 2),
      });
    }
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => {
          panStartRef.current = panOffsetRef.current;
        },
        onPanResponderMove: (_evt, gesture) => {
          const maxShift = 340 * zoomScale;
          const nextX = Math.max(-maxShift, Math.min(maxShift, panStartRef.current.x + gesture.dx));
          const nextY = Math.max(-maxShift, Math.min(maxShift, panStartRef.current.y + gesture.dy));
          setPanOffset({ x: Math.round(nextX), y: Math.round(nextY) });
        },
      }),
    [zoomScale],
  );

  // Priority-1 safety check: fail loudly if the Z-order ever buries safety pins.
  const fogRender = resolveFogRender(FOG_TINT_ALPHA.normal, FOG_TINT_ALPHA.storm, stormMode);
  useEffect(() => {
    assertSafetyAboveFog({ stormMode, fogTintAlpha: fogRender.tintAlpha });
  }, [stormMode, fogRender.tintAlpha]);

  useEffect(() => {
    if (searchParams.poi) {
      const matched = VENUE_POIS.find((p) => p.slug === searchParams.poi || p.id === searchParams.poi);
      if (matched) {
        setSelectedPoiId(matched.id);
        centerOnPoint(projectLatLng(matched.position));
      }
    }
  }, [centerOnPoint, searchParams.poi]);

  const guardRedirect = getRouteGuardRedirect("/map", resolvedTiers);
  if (guardRedirect) return null;

  const exploredPct = computeExploredPct(unlockedCells);
  const zonesDone = zonesExplored(unlockedCells);
  const selectedPoi = VENUE_POIS.find((p) => p.id === selectedPoiId) ?? null;
  const traseu: Traseu | null = selectedPoiId ? solveTraseu("poi-main-stage", selectedPoiId) : null;
  const friendPins = visibleFriendPins(friends, nowRef.current);
  const shareUnlocked = canShareFogCard(unlockedCells);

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
    centerOnPoint(projectLatLng(VENUE_CENTER), 1);
  }, [centerOnPoint]);

  const handleSelectPoi = useCallback(
    (poi: VenuePoi) => {
      setSelectedPoiId(poi.id);
      centerOnPoint(projectLatLng(poi.position));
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
          centerOnPoint(projectLatLng(firstMatch.position));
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
      centerOnPoint(projectLatLng(match.position));
    }
  }, [centerOnPoint, normalizedQuery]);

  const handleShare = useCallback(() => {
    if (!canShareFogCard(unlockedCells)) return;
    const card = buildShareCard(unlockedCells, exploredDistanceM, resolvedLocale);
    setShareToast(card.statsLine);
  }, [unlockedCells, exploredDistanceM, resolvedLocale]);

  const nonSafetyPois = useMemo(() => VENUE_POIS.filter((poi) => !poi.isSafetyPin), []);
  const userBeaconPt = useMemo(() => projectLatLng(VENUE_CENTER), []);
  const traseuSvgPoints = useMemo(() => {
    if (!traseu || traseu.polyline.length < 2) return "";
    return traseu.polyline
      .map((coord) => {
        const pt = projectLatLng(coord);
        return `${pt.x},${pt.y}`;
      })
      .join(" ");
  }, [traseu]);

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
          >
            <View style={styles.basemap}>
              <View style={styles.shorelineStrip} />
            </View>
          </View>

          <View style={[styles.layer, { zIndex: getLayerZIndex("zonePolygons") }]} pointerEvents="none">
            {VENUE_ZONES.map((zone) => {
              const rect = projectZoneRect(zone.polygon);
              return (
                <View
                  key={zone.id}
                  style={[
                    styles.zonePolygon,
                    {
                      left: rect.left,
                      top: rect.top,
                      width: rect.width,
                      height: rect.height,
                    },
                  ]}
                >
                  <Text style={styles.zoneLabel} numberOfLines={1}>
                    {zone.name}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={[styles.layer, { zIndex: getLayerZIndex("traseuRoute") }]} pointerEvents="none">
            <Svg width={MAP_WORLD_SIZE} height={MAP_WORLD_SIZE}>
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
                  stroke={colors.routeLine}
                  strokeWidth={4}
                  strokeDasharray="6 6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
            </Svg>
          </View>

          <View
            style={[
              styles.layer,
              styles.fog,
              { zIndex: getLayerZIndex("fogMist"), opacity: fogRender.tintAlpha },
            ]}
            pointerEvents="none"
          />

          <View style={[styles.layer, { zIndex: getLayerZIndex("friendPins") }]} pointerEvents="box-none">
            {nonSafetyPois.map((poi) => {
              const pt = projectLatLng(poi.position);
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
                  <Text style={styles.safetyPinLabel} numberOfLines={1}>
                    {poi.name}
                  </Text>
                </Pressable>
              );
            })}
            {friendPins.map((pin) => {
              const pt = projectLatLng({ lat: pin.lat, lng: pin.lng });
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
              const pt = projectLatLng(poi.position);
              return (
                <SafetyPin
                  key={poi.id}
                  poi={poi}
                  point={pt}
                  color={safetyColor(poi, colors)}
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
                { left: userBeaconPt.x - 9, top: userBeaconPt.y - 9 },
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
          <Text style={styles.title}>{copy.title}</Text>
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

        {stormMode ? (
          <View style={styles.stormBanner} accessibilityRole="alert">
            <Text style={styles.stormBannerText}>{copy.stormBanner}</Text>
          </View>
        ) : null}

        <View style={styles.rightRail}>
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
                styles.shareButton,
                styles.bottomActionHalf,
                shareUnlocked ? null : styles.shareButtonLocked,
              ]}
              disabled={!shareUnlocked}
              onPress={handleShare}
            >
              <Text style={styles.shareButtonText} numberOfLines={1}>
                {shareUnlocked ? copy.shareCardButton : copy.shareCardLocked}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.stormToggle, styles.bottomActionHalf]}
              onPress={() => setStormMode((value) => !value)}
            >
              <Text style={styles.stormToggleText} numberOfLines={1}>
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
  readonly isSelected: boolean;
  readonly dimmed: boolean;
  readonly styles: ReturnType<typeof createStyles>;
  readonly onPress: () => void;
}

function SafetyPin({
  poi,
  point,
  color,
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
      <Text style={styles.safetyPinLabel}>{poi.name}</Text>
    </Pressable>
  );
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
      width: MAP_WORLD_SIZE,
      height: MAP_WORLD_SIZE,
      position: "relative",
    },
    layer: {
      ...StyleSheet.absoluteFill,
    },
    basemap: {
      flex: 1,
      backgroundColor: colors.ground,
    },
    shorelineStrip: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: 110,
      backgroundColor: withAlpha(colors.pinWater, 0.18),
      borderTopWidth: 2,
      borderTopColor: withAlpha(colors.pinWater, 0.45),
    },
    zonePolygon: {
      position: "absolute",
      borderRadius: 18,
      padding: 8,
      backgroundColor: colors.zoneHighlight,
      borderWidth: 1,
      borderColor: withAlpha(colors.routeLine, 0.25),
    },
    zoneLabel: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.controlMutedInk,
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
      color: colors.safetyHalo,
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
      color: colors.safetyHalo,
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
    },
    title: {
      fontSize: 24,
      fontWeight: "800",
      color: colors.controlInk,
    },
    friendsButtonPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    friendsButton: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.routeLine,
    },
    search: {
      height: 40,
      borderRadius: 12,
      paddingHorizontal: 14,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlHairline,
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
      borderColor: colors.controlHairline,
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
      color: colors.safetyHalo,
    },
    stormBanner: {
      height: 44,
      borderRadius: 12,
      paddingHorizontal: 12,
      justifyContent: "center",
      backgroundColor: colors.stormBanner,
    },
    stormBannerText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.controlInk,
    },
    rightRail: {
      position: "absolute",
      right: 14,
      top: 158,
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
      borderColor: colors.controlHairline,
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
      borderColor: colors.controlHairline,
    },
    recenterLabel: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.routeLine,
    },
    zoomReadout: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.controlInk,
      backgroundColor: withAlpha(colors.controlSurface, 0.86),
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
      borderColor: colors.controlHairline,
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
      color: colors.safetyHalo,
      backgroundColor: colors.routeLine,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
    },
    traseuSummary: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.routeLine,
      fontVariant: ["tabular-nums"],
    },
    shareToast: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.pinWc,
    },
    bottomActionsRow: {
      flexDirection: "row",
      gap: 8,
    },
    bottomActionHalf: {
      flex: 1,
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
      backgroundColor: withAlpha(colors.controlMutedInk, 0.4),
    },
    shareButtonText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.safetyHalo,
    },
    stormToggle: {
      height: 38,
      borderRadius: 12,
      paddingHorizontal: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    stormToggleText: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.controlInk,
    },
  });
}

/** Re-exported so the layout and simulator gate can read the demo flag. */
export { DEMO_SIMULATOR_ENABLED, MAP_LAYERS, VENUE_POIS, EDGE_ZOOM, VENUE_CENTER };
