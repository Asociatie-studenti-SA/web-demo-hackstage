import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderUtilityButtons } from "../../components/ui/HeaderUtilityButtons";
import type { LineupEntry, Locale, LiveCamera, TopTrack } from "./contracts";
import { getStageCopy } from "./i18n";
import { CameraModal } from "./CameraModal";
import { FanReliefBanner } from "./FanReliefBanner";
import { LiveCamerasBand } from "./LiveCamerasBand";
import { LiveHero } from "./LiveHero";
import { LightshowOverlay } from "./LightshowOverlay";
import {
  LIGHTSHOW_BROADCAST_CHANNEL,
  LIGHTSHOW_STORAGE_KEY,
  getActivePatternForArtist,
  parseLightshowPatterns,
  prepareLightshowCue,
  resolveActiveArtistPattern,
  type ArtistLightshowPattern,
  type PreparedCue,
} from "./lightshow";
import { STAGE_UI_GEOMETRY } from "./motion";
import { StageSandboxStore } from "./sandboxApi";
import { TopTracksBand } from "./TopTracksBand";
import { UrmeazaCarousel } from "./UrmeazaCarousel";
import {
  openDeepLink,
  triggerRejectHaptic,
  triggerVoteHaptic
} from "./expoAdapters";
import type { ReliefCta } from "./weather";
import { type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface StageScreenProps {
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onOpenSettings: () => void;
  readonly onOpenNotifications: () => void;
}

/** Assembles the four Page 2 editorial bands plus the SET ANULAT banner. */
export function StageScreen({
  locale,
  themeMode,
  tokens,
  onOpenSettings,
  onOpenNotifications
}: StageScreenProps) {
  const insets = useSafeAreaInsets();
  const copy = getStageCopy(locale);
  const storeRef = useRef(new StageSandboxStore());
  const store = storeRef.current;
  const scrollRef = useRef<ScrollView>(null);

  const [selectedSetId, setSelectedSetId] = useState<string>(() => store.getLiveSet().id);
  const liveSet = useMemo(() => store.getSetById(selectedSetId), [store, selectedSetId]);
  const topTracks = useMemo(() => store.getTopTracksForSet(selectedSetId), [store, selectedSetId]);
  const banner = useMemo(() => store.getFanReliefBanner(), [store]);

  const [sentiment, setSentiment] = useState(() => store.getSentiment());
  const [lineup, setLineup] = useState<readonly LineupEntry[]>(() => store.getLineup());
  const carouselEntries = useMemo(
    () => store.getCarouselEntriesForSelected(selectedSetId),
    [store, selectedSetId, lineup]
  );
  const [activeCamera, setActiveCamera] = useState<LiveCamera | null>(null);
  const [lightshowCue, setLightshowCue] = useState<PreparedCue | null>(null);
  const [activePattern, setActivePattern] = useState<ArtistLightshowPattern>(() =>
    resolveActiveArtistPattern(liveSet.artist.id),
  );
  const lastVoteAtRef = useRef<number>(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncFromStorage = () => {
      setActivePattern(resolveActiveArtistPattern(liveSet.artist.id));
    };
    syncFromStorage();
    const onStorage = (event: StorageEvent) => {
      if (event.key === LIGHTSHOW_STORAGE_KEY) {
        syncFromStorage();
      }
    };
    window.addEventListener("storage", onStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(LIGHTSHOW_BROADCAST_CHANNEL);
        channel.onmessage = (event: MessageEvent) => {
          const data = event.data as { readonly type?: string; readonly payload?: string } | null;
          if (data?.type === "lightshow-sync" && typeof data.payload === "string") {
            const parsed = parseLightshowPatterns(data.payload);
            if (parsed) {
              setActivePattern(getActivePatternForArtist(parsed, liveSet.artist.id));
              return;
            }
          }
          syncFromStorage();
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, [liveSet.artist.id]);

  const handleVote = useCallback(
    (choice: "up" | "down") => {
      const now = Date.now();
      const msSinceLastVote = now - lastVoteAtRef.current;
      const decision = store.castVote(choice, msSinceLastVote);
      if (decision.ok) {
        lastVoteAtRef.current = now;
        setSentiment(store.getSentiment());
        triggerVoteHaptic();
      } else {
        triggerRejectHaptic();
      }
    },
    [store]
  );

  const handleToggleBell = useCallback(
    (entry: LineupEntry) => {
      store.toggleLineupBell(entry.id);
      setLineup(store.getLineup());
    },
    [store]
  );

  const handleSelectLineupEntry = useCallback((entry: LineupEntry) => {
    setSelectedSetId(entry.id);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);

  const handlePlayTrack = useCallback((track: TopTrack) => {
    void openDeepLink(track.outboundUrl ?? track.previewUrl ?? "");
  }, []);

  const handleReliefCta = useCallback((cta: ReliefCta) => {
    void openDeepLink(cta.deepLink);
  }, []);

  const handlePressLightshow = useCallback(() => {
    const latestPattern = resolveActiveArtistPattern(liveSet.artist.id);
    setActivePattern(latestPattern);
    // Safe-mosaic fallback cue: frequency is clamped <= 2.5 Hz inside prepare.
    const cue = prepareLightshowCue(
      {
        scriptId: latestPattern.id,
        startAtUtcMs: Date.now(),
        requestedHz: latestPattern.hz,
        gentleGlow: latestPattern.gentleGlow,
      },
      { cameraBusy: true, torchSupported: false, thermalThrottled: false, gentleGlow: latestPattern.gentleGlow },
      0
    );
    setLightshowCue(cue);
  }, [liveSet.artist.id]);

  return (
    <View style={[styles.root, { backgroundColor: tokens.bg.canvas }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Text style={[styles.title, { color: tokens.text.primary }]}>{copy.title}</Text>
        <HeaderUtilityButtons
          onPressSettings={onOpenSettings}
          onPressNotifications={onOpenNotifications}
        />
      </View>

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + STAGE_UI_GEOMETRY.bottomDockClearance }
        ]}
      >
        <FanReliefBanner
          banner={banner}
          locale={locale}
          themeMode={themeMode}
          tokens={tokens}
          onPressCta={handleReliefCta}
        />

        <LiveHero
          set={liveSet}
          sentiment={sentiment}
          copy={copy}
          locale={locale}
          themeMode={themeMode}
          tokens={tokens}
          onOpenArtist={() => undefined}
          onVote={handleVote}
          onPressLightshow={handlePressLightshow}
        />

        <TopTracksBand
          tracks={topTracks}
          copy={copy}
          themeMode={themeMode}
          tokens={tokens}
          onPlay={handlePlayTrack}
          onSeeAll={() => openDeepLink("stagebuddy://stage/tracks")}
        />

        <LiveCamerasBand
          cameras={store.getCameras()}
          copy={copy}
          locale={locale}
          themeMode={themeMode}
          tokens={tokens}
          onOpenCamera={setActiveCamera}
        />

        <UrmeazaCarousel
          entries={carouselEntries}
          copy={copy}
          themeMode={themeMode}
          tokens={tokens}
          onToggleBell={handleToggleBell}
          onSelectEntry={handleSelectLineupEntry}
        />
      </ScrollView>

      <CameraModal
        camera={activeCamera}
        copy={copy}
        locale={locale}
        themeMode={themeMode}
        tokens={tokens}
        onClose={() => setActiveCamera(null)}
      />

      <LightshowOverlay
        cue={lightshowCue}
        pattern={activePattern}
        copy={copy}
        themeMode={themeMode}
        tokens={tokens}
        onClose={() => setLightshowCue(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  title: {
    fontSize: 30,
    fontWeight: "700"
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 24
  }
});
