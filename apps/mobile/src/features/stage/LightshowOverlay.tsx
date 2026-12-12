import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from "react-native-reanimated";
import type { StageCopy } from "./i18n";
import {
  BrightnessGuard,
  clampFlashHz,
  evaluatePatternAtTime,
  findDefaultLitSector,
  type ArtistLightshowPattern,
  type PreparedCue
} from "./lightshow";
import { expoBrightnessController } from "./expoAdapters";
import {
  colorWithAlpha,
  resolveBlitzPalette,
  type ThemeMode,
  type ThemeTokens
} from "./tokensAdapter";

export interface LightshowOverlayProps {
  readonly cue: PreparedCue | null;
  readonly pattern?: ArtistLightshowPattern | null;
  readonly copy: StageCopy;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onClose: () => void;
}

/**
 * Full-screen monochrome black/white blitz simulator. Simulates a camera
 * torch flash strictly with pure black (off) and pure white (on), clamped
 * <= 2.5 Hz (<= 0.5 Hz smooth pulse in Gentle Glow), driven by the active
 * Ops Console spatial pattern for the phone's simulated crowd sector.
 */
export function LightshowOverlay({
  cue,
  pattern,
  copy,
  tokens,
  onClose
}: LightshowOverlayProps) {
  const blitz = resolveBlitzPalette();
  const [gentleGlow, setGentleGlow] = useState(false);
  const [sector, setSector] = useState<{ readonly row: number; readonly col: number }>(() =>
    pattern ? findDefaultLitSector(pattern) : { row: 0, col: 0 }
  );
  const [sectorPickerOpen, setSectorPickerOpen] = useState(false);
  const [activeFrameIndex, setActiveFrameIndex] = useState(0);

  const progress = useSharedValue(0);
  const brightnessGuardRef = useRef(new BrightnessGuard(expoBrightnessController));

  useEffect(() => {
    setGentleGlow(Boolean(cue && cue.effectiveHz > 0 && cue.effectiveHz <= 0.5));
  }, [cue]);

  useEffect(() => {
    if (!pattern) return;
    setSector((prev) => {
      if (prev.row < pattern.rows && prev.col < pattern.cols) {
        return prev;
      }
      return findDefaultLitSector(pattern);
    });
  }, [pattern]);

  useEffect(() => {
    if (!pattern) return;
    setSector(findDefaultLitSector(pattern));
  }, [pattern?.id]);

  const effectiveHz = cue
    ? clampFlashHz(pattern ? pattern.hz : cue.effectiveHz, gentleGlow)
    : 0;
  const halfPeriodMs = effectiveHz > 0 ? 1000 / (effectiveHz * 2) : 0;

  useEffect(() => {
    const guard = brightnessGuardRef.current;
    if (!cue || effectiveHz <= 0) {
      progress.value = 0;
      void guard.exit();
      return;
    }

    void guard.enter(1);

    if (pattern && pattern.frames.length > 0 && typeof requestAnimationFrame === "function") {
      const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
      let rafId = 0;
      let lastFrameIdx = -1;

      const tick = (now: number) => {
        const elapsed = Math.max(0, now - startedAt);
        const sample = evaluatePatternAtTime(
          pattern,
          elapsed,
          sector.row,
          sector.col,
          gentleGlow
        );
        progress.value = sample.intensity;
        if (sample.frameIndex !== lastFrameIdx) {
          lastFrameIdx = sample.frameIndex;
          setActiveFrameIndex(sample.frameIndex);
        }
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(rafId);
        void guard.exit();
      };
    }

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
  }, [cue, effectiveHz, gentleGlow, halfPeriodMs, pattern, progress, sector.col, sector.row]);

  const flashStyle = useAnimatedStyle(() => ({
    backgroundColor: blitz.on,
    opacity: pattern
      ? progress.value
      : gentleGlow
        ? progress.value
        : progress.value >= 0.65
          ? 1
          : 0
  }));

  const handleToggleGentleGlow = (event?: GestureResponderEvent) => {
    event?.stopPropagation?.();
    setGentleGlow((prev) => !prev);
  };

  const handleToggleSectorPicker = (event?: GestureResponderEvent) => {
    event?.stopPropagation?.();
    setSectorPickerOpen((prev) => !prev);
  };

  const displayedFrame = useMemo(() => {
    if (!pattern || pattern.frames.length === 0) return null;
    return pattern.frames[activeFrameIndex % pattern.frames.length] ?? pattern.frames[0] ?? null;
  }, [activeFrameIndex, pattern]);

  const totalFrames = pattern?.frames.length ?? 0;

  return (
    <Modal visible={cue !== null} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.fill, { backgroundColor: blitz.off }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.lightshowChip}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <Animated.View style={[StyleSheet.absoluteFill, flashStyle]} pointerEvents="none" />
        <View
          style={[
            styles.hudCard,
            {
              backgroundColor: colorWithAlpha(blitz.off, 0.88),
              borderColor: blitz.on
            }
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

          {pattern ? (
            <View style={styles.patternMetaRow}>
              <Text style={[styles.patternNameText, { color: blitz.on }]} numberOfLines={1}>
                {pattern.name} · {copy.patternFrameLabel} {activeFrameIndex + 1}/{Math.max(1, totalFrames)}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: sectorPickerOpen }}
                onPress={handleToggleSectorPicker}
                style={[
                  styles.sectorBtn,
                  {
                    borderColor: blitz.on,
                    backgroundColor: sectorPickerOpen ? blitz.on : blitz.off
                  }
                ]}
              >
                <Text
                  style={[
                    styles.sectorBtnText,
                    { color: sectorPickerOpen ? blitz.off : blitz.on }
                  ]}
                >
                  {copy.patternSectorLabel} R{sector.row + 1}·C{sector.col + 1}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {pattern && sectorPickerOpen && displayedFrame ? (
            <View
              style={[
                styles.sectorGridBox,
                { borderColor: colorWithAlpha(blitz.on, 0.25) }
              ]}
            >
              {Array.from({ length: pattern.rows }, (_, r) => (
                <View key={r} style={styles.sectorGridRow}>
                  {Array.from({ length: pattern.cols }, (_, c) => {
                    const lit = Boolean(displayedFrame.cells[r * pattern.cols + c]);
                    const isSelected = sector.row === r && sector.col === c;
                    return (
                      <Pressable
                        key={c}
                        accessibilityRole="button"
                        accessibilityLabel={`${copy.patternSectorLabel} R${r + 1} C${c + 1}`}
                        onPress={(event) => {
                          event?.stopPropagation?.();
                          setSector({ row: r, col: c });
                        }}
                        style={[
                          styles.sectorCell,
                          {
                            backgroundColor: lit
                              ? blitz.on
                              : colorWithAlpha(blitz.on, 0.16),
                            borderColor: isSelected
                              ? blitz.on
                              : colorWithAlpha(blitz.off, 0.4),
                            borderWidth: isSelected ? 2 : 0.5
                          }
                        ]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          ) : null}

          <Text style={[styles.captionText, { color: blitz.on }]}>
            {copy.lightshowSafety}
          </Text>
        </View>
      </View>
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
    bottom: 32,
    maxWidth: 336,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    alignItems: "center"
  },
  hudRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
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
  patternMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    width: "100%"
  },
  patternNameText: {
    fontSize: 11,
    fontWeight: "600",
    flexShrink: 1
  },
  sectorBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3
  },
  sectorBtnText: {
    fontSize: 10,
    fontWeight: "700"
  },
  sectorGridBox: {
    width: "100%",
    padding: 4,
    borderRadius: 8,
    borderWidth: 1,
    gap: 2
  },
  sectorGridRow: {
    flexDirection: "row",
    gap: 2
  },
  sectorCell: {
    flex: 1,
    height: 7,
    borderRadius: 1.5
  },
  captionText: {
    fontSize: 12,
    fontWeight: "700"
  }
});
