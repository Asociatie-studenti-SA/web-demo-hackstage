import React, { useMemo, useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

export interface ImageProps {
  readonly source?: { readonly uri?: string } | string | number | null;
  readonly style?: StyleProp<ViewStyle>;
  readonly contentFit?: "cover" | "contain" | "fill" | "none" | "scale-down";
  readonly recyclingKey?: string;
  readonly accessibilityLabel?: string;
  readonly transition?: number;
}

function isSyntheticOfflineUri(uri: string): boolean {
  return (
    !uri ||
    uri.startsWith("stagebuddy://") ||
    uri.includes("cdn.stagebuddy.ro") ||
    uri.includes("r2.stagebuddy.ro") ||
    uri.includes("example.com")
  );
}

function hashSlug(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildPosterDataUri(uri: string): string {
  const clean = uri.split("?")[0] ?? "stagebuddy";
  const lastSegment = clean.split("/").filter(Boolean).pop() ?? "StageBuddy";
  const label = lastSegment
    .replace(/\.(webp|jpg|jpeg|png|mp4)$/i, "")
    .replace(/[-_]+/g, " ")
    .slice(0, 26);
  const hash = hashSlug(uri);
  const palettes = [
    ["#4A2552", "#9428AA", "#C22DA6"],
    ["#252A4A", "#4A2552", "#A82291"],
    ["#3B1945", "#8C2398", "#F5C542"],
    ["#260F2E", "#4A2552", "#DF2349"],
  ];
  const [c1, c2, c3] = palettes[hash % palettes.length]!;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="55%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="${c3}" stop-opacity="0.85"/>
      </linearGradient>
    </defs>
    <rect width="360" height="480" fill="url(#g)"/>
    <circle cx="290" cy="90" r="95" fill="#FFFFFF" fill-opacity="0.08"/>
    <circle cx="70" cy="390" r="120" fill="#FFFFFF" fill-opacity="0.06"/>
    <path d="M0 360 Q90 315 180 350 T360 330 L360 480 L0 480 Z" fill="#090B0E" fill-opacity="0.34"/>
    <text x="24" y="428" fill="#FFFFFF" fill-opacity="0.92" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="700">${label.replace(/[<>&'"]/g, "")}</text>
    <text x="24" y="452" fill="#FFFFFF" fill-opacity="0.68" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="600">BEACH, PLEASE! 2026 · COSTINESTI</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function Image({
  source,
  style,
  contentFit = "cover",
  accessibilityLabel,
}: ImageProps): React.ReactElement {
  const rawUri =
    typeof source === "string"
      ? source
      : source && typeof source === "object" && "uri" in source
        ? source.uri ?? ""
        : "";
  const [errored, setErrored] = useState(false);

  const resolvedSrc = useMemo(() => {
    if (errored || isSyntheticOfflineUri(rawUri)) {
      return buildPosterDataUri(rawUri || "stagebuddy-media");
    }
    return rawUri;
  }, [errored, rawUri]);

  const flat = StyleSheet.flatten(style) as React.CSSProperties | undefined;

  return (
    <View style={[style, { overflow: "hidden" }]}>
      <img
        src={resolvedSrc}
        alt={accessibilityLabel ?? ""}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        onError={() => setErrored(true)}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          objectFit: contentFit === "cover" ? "cover" : contentFit === "contain" ? "contain" : "fill",
          borderRadius: flat?.borderRadius,
          userSelect: "none",
          WebkitUserSelect: "none",
          pointerEvents: "none",
        }}
      />
    </View>
  );
}

export default Image;
