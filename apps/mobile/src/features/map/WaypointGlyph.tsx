import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Polygon, Rect } from "react-native-svg";
import type { VenuePoi } from "./venue.ts";
import type { WaypointKind } from "./waypointStyle.ts";

export interface WaypointGlyphProps {
  readonly kind: WaypointKind;
  readonly color: string;
  readonly size?: number;
}

/**
 * Vector symbol for each map waypoint & filter category.
 * Uses react-native-svg primitives only (zero raw hex, zero className).
 */
export function WaypointGlyph({ kind, color, size = 16 }: WaypointGlyphProps): React.JSX.Element {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {kind === "stage" ? (
        <>
          <Path
            d="M9 17V6l10-2v11"
            fill="none"
            stroke={color}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx={6.5} cy={17.5} r={2.5} fill={color} />
          <Circle cx={16.5} cy={15.5} r={2.5} fill={color} />
        </>
      ) : null}

      {kind === "food" ? (
        <>
          <Path
            d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18"
            fill="none"
            stroke={color}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M16 3c1.8 1.4 2.4 4.2 2.4 7H16v11"
            fill="none"
            stroke={color}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}

      {kind === "wc" ? (
        <>
          <Circle cx={7.5} cy={6} r={1.8} fill={color} />
          <Path
            d="M5 10.5h5v4.5H8.8v5.5H6.2V15H5z"
            fill={color}
          />
          <Line x1={12.2} y1={4.5} x2={12.2} y2={20} stroke={color} strokeWidth={1.6} strokeLinecap="round" />
          <Circle cx={16.8} cy={6} r={1.8} fill={color} />
          <Path
            d="M14.5 10.5h4.6l1.1 5.5h-2v4.5h-2.8V16h-2z"
            fill={color}
          />
        </>
      ) : null}

      {kind === "info" ? (
        <>
          <Circle cx={12} cy={6.2} r={1.8} fill={color} />
          <Rect x={10.4} y={10.2} width={3.2} height={9.6} rx={1.6} fill={color} />
        </>
      ) : null}

      {kind === "medical" ? (
        <>
          <Rect x={9.8} y={4} width={4.4} height={16} rx={1.3} fill={color} />
          <Rect x={4} y={9.8} width={16} height={4.4} rx={1.3} fill={color} />
        </>
      ) : null}

      {kind === "water" ? (
        <Path
          d="M12 3.2C9 7.8 6.5 11.1 6.5 14.3a5.5 5.5 0 0 0 11 0C17.5 11.1 15 7.8 12 3.2z"
          fill={color}
        />
      ) : null}

      {kind === "exit" ? (
        <>
          <Path
            d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10"
            fill="none"
            stroke={color}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M10 12h10m-3.8-4 4 4-4 4"
            fill="none"
            stroke={color}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}
    </Svg>
  );
}

export interface WaypointPinMarkerProps {
  readonly poi: VenuePoi;
  readonly kind: WaypointKind;
  readonly point: { readonly x: number; readonly y: number };
  readonly color: string;
  readonly iconColor: string;
  readonly haloColor: string;
  readonly ringColor: string;
  readonly calloutBg: string;
  readonly calloutText: string;
  readonly isSelected: boolean;
  readonly dimmed: boolean;
  readonly isSafety: boolean;
  readonly onPress: () => void;
}

const PIN_WRAPPER_WIDTH = 128;

export function WaypointPinMarker({
  poi,
  kind,
  point,
  color,
  iconColor,
  haloColor,
  ringColor,
  calloutBg,
  calloutText,
  isSelected,
  dimmed,
  isSafety,
  onPress,
}: WaypointPinMarkerProps): React.JSX.Element {
  const diameter = isSafety ? 40 : 36;
  const tailHeight = 8;
  const totalHeight = diameter + tailHeight;

  return (
    <View
      style={[
        styles.wrapper,
        {
          left: point.x - PIN_WRAPPER_WIDTH / 2,
          top: point.y - totalHeight,
          width: PIN_WRAPPER_WIDTH,
          height: totalHeight,
          opacity: dimmed ? 0.36 : 1,
        },
      ]}
      pointerEvents="box-none"
    >
      {isSelected ? (
        <View
          style={[
            styles.calloutPill,
            {
              bottom: totalHeight + 4,
              backgroundColor: calloutBg,
              borderColor: color,
            },
          ]}
          pointerEvents="none"
        >
          <Text style={[styles.calloutText, { color: calloutText }]} numberOfLines={1}>
            {poi.name}
          </Text>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={poi.name}
        onPress={onPress}
        style={[
          styles.pinPressable,
          isSelected ? styles.selectedScale : null,
        ]}
      >
        <View
          style={[
            styles.circleHead,
            {
              width: diameter,
              height: diameter,
              borderRadius: diameter / 2,
              backgroundColor: color,
              borderColor: isSelected ? ringColor : haloColor,
              borderWidth: isSelected ? 3 : isSafety ? 2.5 : 2,
            },
          ]}
        >
          <WaypointGlyph kind={kind} color={iconColor} size={isSafety ? 19 : 17} />
        </View>
        <View style={styles.tailWrap}>
          <Svg width={14} height={tailHeight} viewBox="0 0 14 8">
            <Polygon points="0,0 14,0 7,8" fill={color} />
          </Svg>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  calloutPill: {
    position: "absolute",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  calloutText: {
    fontSize: 11,
    fontWeight: "800",
  },
  pinPressable: {
    alignItems: "center",
    justifyContent: "flex-end",
  },
  selectedScale: {
    transform: [{ scale: 1.12 }],
  },
  circleHead: {
    alignItems: "center",
    justifyContent: "center",
  },
  tailWrap: {
    marginTop: -2,
    alignItems: "center",
  },
});
