import React, { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

export interface VideoPlayer {
  loop: boolean;
  muted: boolean;
  timeUpdateEventInterval: number;
  currentTime: number;
  readonly duration: number;
  readonly sourceUrl: string;
  readonly isPlaying: boolean;
  play: () => void;
  pause: () => void;
  replace: (nextSource: string) => void;
  addListener: (
    eventName: "timeUpdate",
    listener: (payload: { readonly currentTime: number }) => void,
  ) => { readonly remove: () => void };
  _subscribeUi: (listener: () => void) => () => void;
}

function isOfflineMediaUrl(url: string): boolean {
  return (
    !url ||
    url.startsWith("stagebuddy://") ||
    url.includes("cdn.stagebuddy.ro") ||
    url.includes("r2.stagebuddy.ro") ||
    url.includes("example.com")
  );
}

export function useVideoPlayer(
  initialSource: string,
  setup?: (player: VideoPlayer) => void,
): VideoPlayer {
  const playerRef = useRef<VideoPlayer | null>(null);
  const stateRef = useRef({
    sourceUrl: initialSource,
    loop: true,
    muted: false,
    timeUpdateEventInterval: 0.2,
    currentTime: 0,
    duration: 15,
    isPlaying: false,
    timeListeners: new Set<(payload: { readonly currentTime: number }) => void>(),
    uiListeners: new Set<() => void>(),
  });

  if (!playerRef.current) {
    const notifyUi = () => {
      for (const fn of stateRef.current.uiListeners) {
        fn();
      }
    };
    const player: VideoPlayer = {
      get loop() {
        return stateRef.current.loop;
      },
      set loop(val: boolean) {
        stateRef.current.loop = Boolean(val);
      },
      get muted() {
        return stateRef.current.muted;
      },
      set muted(val: boolean) {
        stateRef.current.muted = Boolean(val);
        notifyUi();
      },
      get timeUpdateEventInterval() {
        return stateRef.current.timeUpdateEventInterval;
      },
      set timeUpdateEventInterval(val: number) {
        if (Number.isFinite(val) && val > 0) {
          stateRef.current.timeUpdateEventInterval = val;
        }
      },
      get currentTime() {
        return stateRef.current.currentTime;
      },
      set currentTime(val: number) {
        if (Number.isFinite(val)) {
          stateRef.current.currentTime = Math.max(0, val);
          notifyUi();
        }
      },
      get duration() {
        return stateRef.current.duration;
      },
      get sourceUrl() {
        return stateRef.current.sourceUrl;
      },
      get isPlaying() {
        return stateRef.current.isPlaying;
      },
      play() {
        stateRef.current.isPlaying = true;
        notifyUi();
      },
      pause() {
        stateRef.current.isPlaying = false;
        notifyUi();
      },
      replace(nextSource: string) {
        stateRef.current.sourceUrl = nextSource;
        stateRef.current.currentTime = 0;
        notifyUi();
      },
      addListener(eventName, listener) {
        if (eventName === "timeUpdate") {
          stateRef.current.timeListeners.add(listener);
        }
        return {
          remove() {
            stateRef.current.timeListeners.delete(listener);
          },
        };
      },
      _subscribeUi(listener) {
        stateRef.current.uiListeners.add(listener);
        return () => {
          stateRef.current.uiListeners.delete(listener);
        };
      },
    };
    playerRef.current = player;
    setup?.(player);
  }

  useEffect(() => {
    if (initialSource && stateRef.current.sourceUrl !== initialSource) {
      stateRef.current.sourceUrl = initialSource;
      for (const fn of stateRef.current.uiListeners) {
        fn();
      }
    }
  }, [initialSource]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const s = stateRef.current;
      if (!s.isPlaying) {
        return;
      }
      s.currentTime += 0.2;
      if (s.currentTime >= s.duration) {
        s.currentTime = s.loop ? 0 : s.duration;
        if (!s.loop) {
          s.isPlaying = false;
        }
      }
      for (const listener of s.timeListeners) {
        listener({ currentTime: s.currentTime });
      }
      for (const fn of s.uiListeners) {
        fn();
      }
    }, 200);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  return playerRef.current;
}

export interface VideoViewProps {
  readonly player: VideoPlayer;
  readonly style?: StyleProp<ViewStyle>;
  readonly contentFit?: "cover" | "contain" | "fill";
  readonly nativeControls?: boolean;
}

export function VideoView({
  player,
  style,
}: VideoViewProps): React.ReactElement {
  const [, setTick] = useState(0);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    return player._subscribeUi(() => setTick((t) => t + 1));
  }, [player]);

  const source = player.sourceUrl;
  const useSyntheticCanvas = videoError || isOfflineMediaUrl(source);

  const label = useMemo(() => {
    const clean = (source || "stagebuddy-live").split("?")[0] ?? "stagebuddy-live";
    return (clean.split("/").filter(Boolean).pop() ?? "Main Stage")
      .replace(/\.(mp4|mov|webm)$/i, "")
      .replace(/[-_]+/g, " ")
      .toUpperCase();
  }, [source]);

  if (!useSyntheticCanvas) {
    return (
      <View style={[style, { overflow: "hidden", backgroundColor: "#260F2E" }]}>
        <video
          src={source}
          loop={player.loop}
          muted={player.muted}
          autoPlay={player.isPlaying}
          playsInline
          onError={() => setVideoError(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      </View>
    );
  }

  const secs = Math.floor(player.currentTime);
  const mm = String(Math.floor(secs / 60)).padStart(2, "0");
  const ss = String(secs % 60).padStart(2, "0");
  const pulsePct = Math.round(((player.currentTime % 3) / 3) * 100);

  return (
    <View
      style={[
        style,
        {
          overflow: "hidden",
          backgroundColor: "#260F2E",
          backgroundImage:
            "radial-gradient(circle at 28% 22%, rgba(194,45,166,0.48), transparent 55%), radial-gradient(circle at 75% 78%, rgba(74,37,82,0.85), #1A0B24 72%)",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          gap: 8,
        } as unknown as ViewStyle,
      ]}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 4,
          height: 36,
          opacity: 0.9,
        }}
      >
        {[18, 30, 22, 34, 16, 28, 24].map((h, i) => {
          const factor = player.isPlaying ? 0.55 + ((pulsePct + i * 23) % 45) / 100 : 0.45;
          return (
            <View
              key={i}
              style={{
                width: 4,
                height: Math.round(h * factor),
                borderRadius: 2,
                backgroundColor: i % 2 === 0 ? "#C22DA6" : "#FFFFFF",
              }}
            />
          );
        })}
      </View>

      <Text
        numberOfLines={1}
        style={{
          color: "#FFFFFF",
          fontSize: 11,
          fontWeight: "700",
          letterSpacing: 0.8,
          opacity: 0.86,
        }}
      >
        {label}
      </Text>

      <View
        style={{
          backgroundColor: "rgba(9,11,14,0.52)",
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 3,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.16)",
        }}
      >
        <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "700" }}>
          {player.isPlaying ? "▶ PLAYING" : "❚❚ PAUSED"} · {mm}:{ss}
        </Text>
      </View>
    </View>
  );
}
