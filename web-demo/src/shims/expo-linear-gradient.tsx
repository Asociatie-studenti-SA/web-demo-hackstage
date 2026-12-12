import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

export interface LinearGradientProps {
  readonly colors: readonly string[];
  readonly start?: { readonly x: number; readonly y: number };
  readonly end?: { readonly x: number; readonly y: number };
  readonly locations?: readonly number[];
  readonly style?: StyleProp<ViewStyle>;
  readonly pointerEvents?: "box-none" | "none" | "box-only" | "auto";
  readonly children?: React.ReactNode;
}

export function LinearGradient({
  colors,
  start = { x: 0.5, y: 0 },
  end = { x: 0.5, y: 1 },
  locations,
  style,
  pointerEvents,
  children,
}: LinearGradientProps): React.ReactElement {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const angleDeg =
    dx === 0 && dy === 0 ? 180 : Math.round((Math.atan2(dy, dx) * 180) / Math.PI + 90);

  const stops = colors
    .map((color, idx) => {
      const loc = locations?.[idx];
      return typeof loc === "number" ? `${color} ${Math.round(loc * 100)}%` : color;
    })
    .join(", ");

  const gradientStyle =
    colors.length >= 2
      ? ({ backgroundImage: `linear-gradient(${angleDeg}deg, ${stops})` } as unknown as ViewStyle)
      : ({ backgroundColor: colors[0] ?? "transparent" } as ViewStyle);

  return (
    <View pointerEvents={pointerEvents} style={[style, gradientStyle]}>
      {children}
    </View>
  );
}

export default LinearGradient;
