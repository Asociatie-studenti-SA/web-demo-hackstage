import React, { useCallback } from "react";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { FlashList } from "@shopify/flash-list";
import type { LineupEntry } from "./contracts";
import type { StageCopy } from "./i18n";
import { STAGE_UI_GEOMETRY } from "./motion";
import { BellIcon, LiveDotIcon } from "./StageIcons";
import { resolveStageInks, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface UrmeazaCarouselProps {
  readonly entries: readonly LineupEntry[];
  readonly copy: StageCopy;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onToggleBell: (entry: LineupEntry) => void;
  readonly onSelectEntry?: (entry: LineupEntry) => void;
}

/**
 * Band 4: "Urmează:" lineup carousel (comma-below diacritics, never the typo).
 * Tapping an artist card opens that artist on Pe scenă; when a future artist is
 * active, the currently LIVE artist appears highlighted in the vacated slot.
 */
export function UrmeazaCarousel({
  entries,
  copy,
  themeMode,
  tokens,
  onToggleBell,
  onSelectEntry
}: UrmeazaCarouselProps) {
  const inks = resolveStageInks(themeMode, tokens);

  const renderItem = useCallback(
    ({ item }: { item: LineupEntry }) => {
      const highlightedLive = Boolean(item.isLive);
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.artistName}
          onPress={() => onSelectEntry?.(item)}
          style={[
            styles.card,
            {
              backgroundColor: highlightedLive ? tokens.brand.orchidStart : tokens.brand.plum,
              borderColor: highlightedLive ? tokens.accent.coral : tokens.brand.plum
            }
          ]}
        >
          <View style={styles.cardTopRow}>
            <Text numberOfLines={1} style={[styles.artist, { color: inks.onDarkSurface }]}>
              {item.artistName}
            </Text>
            {highlightedLive ? (
              <View style={[styles.livePill, { backgroundColor: tokens.brand.plum }]}>
                <LiveDotIcon color={tokens.accent.coral} />
                <Text style={[styles.livePillText, { color: inks.onDarkSurface }]}>
                  {copy.liveNow}
                </Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: item.bellArmed }}
                accessibilityLabel={item.bellArmed ? copy.bellDisarmA11y : copy.bellArmA11y}
                hitSlop={12}
                onPress={(event?: GestureResponderEvent) => {
                  event?.stopPropagation?.();
                  onToggleBell(item);
                }}
              >
                <BellIcon
                  color={item.bellArmed ? tokens.accent.gold : inks.onDarkMuted}
                  filled={item.bellArmed}
                  size={20}
                />
              </Pressable>
            )}
          </View>
          {highlightedLive ? (
            <Text numberOfLines={1} style={[styles.liveBackHint, { color: inks.onDarkSurface }]}>
              {copy.backToLiveHint}
            </Text>
          ) : null}
          <Text style={[styles.time, { color: highlightedLive ? inks.onDarkSurface : inks.onDarkMuted }]}>
            {`${copy.startLabel} ${item.startLabel} · ${copy.endLabel} ${item.endLabel}`}
          </Text>
        </Pressable>
      );
    },
    [copy, inks, onSelectEntry, onToggleBell, tokens]
  );

  return (
    <View style={styles.band}>
      <Text style={[styles.title, { color: tokens.text.primary }]}>{copy.upNext}</Text>
      <FlashList
        data={entries as LineupEntry[]}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item.id}
        getItemType={() => "lineup"}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    gap: 12
  },
  title: {
    fontSize: 18,
    fontWeight: "700"
  },
  listContent: {
    paddingRight: 12
  },
  card: {
    width: STAGE_UI_GEOMETRY.lineupCardWidth,
    borderRadius: STAGE_UI_GEOMETRY.lineupCardRadius,
    borderWidth: 2,
    marginRight: 12,
    padding: 14,
    gap: 8
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  artist: {
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 3
  },
  livePillText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4
  },
  liveBackHint: {
    fontSize: 11,
    fontWeight: "700"
  },
  time: {
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"]
  }
});
