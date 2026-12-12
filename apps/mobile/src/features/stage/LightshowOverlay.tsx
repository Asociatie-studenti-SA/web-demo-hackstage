import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from "react-native-reanimated";
import type { StageCopy } from "./i18n";
import { BrightnessGuard, clampFlashHz, type PreparedCue } from "./lightshow";
import { expoBrightnessController } from "./expoAdapters";
import { resolveBlitzPalette, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface LightshowOverlayProps {
  readonly cue: PreparedCue | null;
  readonly copy: StageCopy;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onClose: () => void;
}

/**
 * Full-screen monochrome black/white blitz simulator. Simulates a camera
 * torch flash strictly with pure black (off) and pure white (on), clamped
 * <= 2.5 Hz (<= 0.5 Hz smooth pulse in Gentle Glow).
 */
export function LightshowOverlay({
  cue,
  copy,
  onClose
}: LightshowOverlayProps) {
  const blitz = resolveBlitzPalette();
  const [gentleGlow, setGentleGlow] = useState(false);
  const progress = useSharedValue(0);
  const brightnessGuardRef = useRef(new BrightnessGuard(expoBrightnessController));

  useEffect(() => {
    setGentleGlow(Boolean(cue && cue.effectiveHz > 0 && cue.effectiveHz <= 0.5));
  }, [cue]);

  const effectiveHz = cue ? clampFlashHz(cue.effectiveHz, gentleGlow) : 0;
  const halfPeriodMs = effectiveHz > 0 ? 1000 / (effectiveHz * 2) : 0;

  useEffect(() => {
    const guard = brightnessGuardRef.current;
    if (!cue || effectiveHz <= 0) {
      progress.value = 0;
      void guard.exit();
      return;
    }
    void guard.enter(1);
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, { duration: halfPeriodMs }),
      -1,
      true,
      undefined,
      ReduceMotion.System
    );
    return () => {
      void guard.exit();
    };
  }, [cue, effectiveHz, halfPeriodMs, progress]);

  const flashStyle = useAnimatedStyle(() => ({
    backgroundColor: blitz.on,
    opacity: gentleGlow ? progress.value : progress.value >= 0.65 ? 1 : 0
  }));

  const handleToggleGentleGlow = (event?: GestureResponderEvent) => {
    event?.stopPropagation?.();
    setGentleGlow((prev) => !prev);
  };

  return (
    <Modal visible={cue !== null} animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.fill, { backgroundColor: blitz.off }]}
        onPress={onClose}
        accessibilityRole="button"
      >
        <Animated.View style={[StyleSheet.absoluteFill, flashStyle]} pointerEvents="none" />
        <View
          style={[
            styles.hudCard,
            { backgroundColor: blitz.off, borderColor: blitz.on }
          ]}
        >
          <View style={styles.hudRow}>
            <Text style={[styles.hudTitle, { color: blitz.on }]}>
              {gentleGlow
                ? `${copy.gentleGlow.toUpperCase()} · ${effectiveHz.toFixed(1)} Hz`
                : `BLITZ · ${effectiveHz.toFixed(1)} Hz`}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: gentleGlow }}
              onPress={handleToggleGentleGlow}
              style={[
                styles.gentleBtn,
                {
                  borderColor: blitz.on,
                  backgroundColor: gentleGlow ? blitz.on : blitz.off
                }
              ]}
            >
              <Text
                style={[
                  styles.gentleBtnText,
                  { color: gentleGlow ? blitz.off : blitz.on }
                ]}
              >
                {copy.gentleGlow}
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.captionText, { color: blitz.on }]}>
            {copy.lightshowSafety}
          </Text>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1
  },
  hudCard: {
    position: "absolute",
    alignSelf: "center",
    bottom: 36,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    alignItems: "center"
  },
  hudRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  hudTitle: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.6
  },
  gentleBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  gentleBtnText: {
    fontSize: 11,
    fontWeight: "700"
  },
  captionText: {
    fontSize: 12,
    fontWeight: "700"
  }
});
