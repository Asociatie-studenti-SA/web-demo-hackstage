import type {
  LineupEntry,
  LiveCamera,
  SentimentSnapshot,
  StageChip,
  StageSet,
  StageWeather,
  TopTrack
} from "./contracts.ts";
import { SENTIMENT_QUORUM, applyVoteToggle, evaluateVoteAttempt } from "./sentiment.ts";
import type { VoteDecision } from "./sentiment.ts";
import { buildFanReliefBanner, mapForecastToWeather } from "./weather.ts";
import type { CachedForecast, FanReliefBanner } from "./weather.ts";

/**
 * Deterministic offline sandbox for Tab Pe scenă. Mirrors the shape of the
 * Tier 3 edge functions (S19) so the screen renders identically with no network
 * and the showcase LIVE artist is pre-seeded past the sentiment quorum.
 */

const COSTINESTI_FORECAST: CachedForecast = {
  conditionCode: "clear",
  temperatureC: 20,
  fetchedAtMs: 0
};

function liveWeather(nowMs: number): StageWeather {
  return mapForecastToWeather(COSTINESTI_FORECAST, nowMs, Number.POSITIVE_INFINITY);
}

const HERO_CHIPS: readonly StageChip[] = [
  { kind: "genre", glyph: "🎵", labelRo: "Trap", labelEn: "Trap" },
  { kind: "language", glyph: "🌐", labelRo: "Română", labelEn: "Romanian" },
  { kind: "lightshow", glyph: "✦", labelRo: "Light show", labelEn: "Light show" },
  { kind: "weather", glyph: "🌙", labelRo: "Senin 20°C", labelEn: "Clear 20°C" }
];

const TOP_TRACKS: readonly TopTrack[] = [
  {
    id: "trk-nbn-1",
    title: "Victoria",
    rank: 1,
    outboundUrl: "https://www.deezer.com/track/2583644182",
    previewUrl: "stagebuddy://preview/trk-nbn-1",
    coverUrl: "https://cdn-images.dzcdn.net/images/cover/222a129b7b9960817a5516a1aa7100a2/250x250-000000-80-0-0.jpg"
  },
  {
    id: "trk-nbn-2",
    title: "Terorist",
    rank: 2,
    outboundUrl: "https://www.deezer.com/track/2132759577",
    previewUrl: "stagebuddy://preview/trk-nbn-2",
    coverUrl: "https://cdn-images.dzcdn.net/images/cover/5a7cf890b5fc14a64be6579d14c7cb20/250x250-000000-80-0-0.jpg"
  },
  {
    id: "trk-nbn-3",
    title: "Știu ce vrea",
    rank: 3,
    outboundUrl: "https://www.deezer.com/track/4172269592",
    previewUrl: "stagebuddy://preview/trk-nbn-3",
    coverUrl: "https://cdn-images.dzcdn.net/images/cover/e4a82712f829ac1b132adc63e8c6fc8e/250x250-000000-80-0-0.jpg"
  },
  {
    id: "trk-nbn-4",
    title: "BENZ",
    rank: 4,
    outboundUrl: "https://www.deezer.com/track/2132759527",
    previewUrl: "stagebuddy://preview/trk-nbn-4",
    coverUrl: "https://cdn-images.dzcdn.net/images/cover/5a7cf890b5fc14a64be6579d14c7cb20/250x250-000000-80-0-0.jpg"
  },
  {
    id: "trk-nbn-5",
    title: "KraZy",
    rank: 5,
    outboundUrl: "https://www.deezer.com/track/1589785922",
    previewUrl: "stagebuddy://preview/trk-nbn-5",
    coverUrl: "https://cdn-images.dzcdn.net/images/cover/7bef690ba6deabef8372088573a36c76/250x250-000000-80-0-0.jpg"
  }
];

interface ArtistCatalogEntry {
  readonly artist: StageSet["artist"];
  readonly startLabel: string;
  readonly endLabel: string;
  readonly chips: readonly StageChip[];
  readonly tracks: readonly TopTrack[];
}

const ARTIST_CATALOG: Readonly<Record<string, ArtistCatalogEntry>> = {
  "set-velea": {
    artist: {
      id: "art-alex-velea",
      name: "ALEX VELEA",
      cutoutUrl:
        "https://cdn-images.dzcdn.net/images/artist/30423892ba456749c4f56436018189bf/500x500-000000-80-0-0.jpg",
      bio: {
        bioRo: "Alex Velea aduce show-ul de pop și dance-urban pe scena principală.",
        bioEn: "Alex Velea brings his pop and urban-dance live show to the main stage."
      }
    },
    startLabel: "22:45",
    endLabel: "23:30",
    chips: [
      { kind: "genre", glyph: "🎵", labelRo: "Pop / Dance", labelEn: "Pop / Dance" },
      { kind: "language", glyph: "🌐", labelRo: "Română", labelEn: "Romanian" },
      { kind: "lightshow", glyph: "✦", labelRo: "Light show", labelEn: "Light show" },
      { kind: "weather", glyph: "🌙", labelRo: "Senin 20°C", labelEn: "Clear 20°C" }
    ],
    tracks: [
      {
        id: "trk-velea-1",
        title: "Bam Bam",
        rank: 1,
        outboundUrl: "https://www.deezer.com/track/3091837151",
        previewUrl: "stagebuddy://preview/trk-velea-1",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/3c0c872a014a570650ade5ca027955b9/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-velea-2",
        title: "Cai verzi pe pereți",
        rank: 2,
        outboundUrl: "https://www.deezer.com/track/3374196121",
        previewUrl: "stagebuddy://preview/trk-velea-2",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/3f1b943a03928348964735c9767ab6ac/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-velea-3",
        title: "Minim doi",
        rank: 3,
        outboundUrl: "https://www.deezer.com/track/3375956531",
        previewUrl: "stagebuddy://preview/trk-velea-3",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/57e47c0c85fe3bbece690e75bef5f201/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-velea-4",
        title: "E marfă tare",
        rank: 4,
        outboundUrl: "https://www.deezer.com/track/3370867671",
        previewUrl: "stagebuddy://preview/trk-velea-4",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/57e47c0c85fe3bbece690e75bef5f201/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-velea-5",
        title: "Fake-Urile",
        rank: 5,
        outboundUrl: "https://www.deezer.com/track/1106348002",
        previewUrl: "stagebuddy://preview/trk-velea-5",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/389efc80bdc4dc942fff8e1cc1041183/250x250-000000-80-0-0.jpg"
      }
    ]
  },
  "set-mgk": {
    artist: {
      id: "art-mgk666",
      name: "MGK",
      cutoutUrl:
        "https://cdn-images.dzcdn.net/images/cover/93b3c7e71e0b47daf45739ebc808063b/500x500-000000-80-0-0.jpg",
      bio: {
        bioRo: "MGK666 urcă pe scena principală cu hiturile de trap ale generației.",
        bioEn: "MGK666 takes the main stage with generation-defining Romanian trap hits."
      }
    },
    startLabel: "23:30",
    endLabel: "00:30",
    chips: [
      { kind: "genre", glyph: "🎵", labelRo: "Trap", labelEn: "Trap" },
      { kind: "language", glyph: "🌐", labelRo: "Română", labelEn: "Romanian" },
      { kind: "lightshow", glyph: "✦", labelRo: "Light show", labelEn: "Light show" },
      { kind: "weather", glyph: "🌙", labelRo: "Senin 19°C", labelEn: "Clear 19°C" }
    ],
    tracks: [
      {
        id: "trk-mgk-1",
        title: "Tokyo Drift",
        rank: 1,
        outboundUrl: "https://www.deezer.com/track/2450028215",
        previewUrl: "stagebuddy://preview/trk-mgk-1",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/2abffea125eaeaf7deab6a31104ce992/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-mgk-2",
        title: "BIG BEN",
        rank: 2,
        outboundUrl: "https://www.deezer.com/track/2866966302",
        previewUrl: "stagebuddy://preview/trk-mgk-2",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/93b3c7e71e0b47daf45739ebc808063b/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-mgk-3",
        title: "Libera",
        rank: 3,
        outboundUrl: "https://www.deezer.com/track/2231017467",
        previewUrl: "stagebuddy://preview/trk-mgk-3",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/f9390a58fda2d1982e0b088bbf281294/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-mgk-4",
        title: "X6 V2",
        rank: 4,
        outboundUrl: "https://www.deezer.com/track/3407741241",
        previewUrl: "stagebuddy://preview/trk-mgk-4",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/a0028d7910ca23f39147eeef043279fa/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-mgk-5",
        title: "Femeia Mea",
        rank: 5,
        outboundUrl: "https://www.deezer.com/track/2007934237",
        previewUrl: "stagebuddy://preview/trk-mgk-5",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/a3ce11d6301c70a707f8826cf1e1b1d7/250x250-000000-80-0-0.jpg"
      }
    ]
  },
  "set-carlas": {
    artist: {
      id: "art-carlas-dreams",
      name: "CARLA'S DREAMS",
      cutoutUrl:
        "https://cdn-images.dzcdn.net/images/artist/d20ee9e41948e8bd18a00bede8cd713f/500x500-000000-80-0-0.jpg",
      bio: {
        bioRo: "Carla's Dreams închide noaptea pe scena principală cu un show complet live.",
        bioEn: "Carla's Dreams closes the night on the main stage with a full live set."
      }
    },
    startLabel: "00:30",
    endLabel: "01:30",
    chips: [
      { kind: "genre", glyph: "🎵", labelRo: "Pop / Alt", labelEn: "Pop / Alt" },
      { kind: "language", glyph: "🌐", labelRo: "Română", labelEn: "Romanian" },
      { kind: "lightshow", glyph: "✦", labelRo: "Light show", labelEn: "Light show" },
      { kind: "weather", glyph: "🌙", labelRo: "Senin 18°C", labelEn: "Clear 18°C" }
    ],
    tracks: [
      {
        id: "trk-cd-1",
        title: "Sub Pielea Mea",
        rank: 1,
        outboundUrl: "https://www.deezer.com/track/138341617",
        previewUrl: "stagebuddy://preview/trk-cd-1",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/3718ba12e25f7e77d81ada11221e81d3/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-cd-2",
        title: "P.O.H.U.I.",
        rank: 2,
        outboundUrl: "https://www.deezer.com/track/74195985",
        previewUrl: "stagebuddy://preview/trk-cd-2",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/16d679eaa12e3b9d540aaf377a165c82/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-cd-3",
        title: "Cum Ne Noi",
        rank: 3,
        outboundUrl: "https://www.deezer.com/track/138341589",
        previewUrl: "stagebuddy://preview/trk-cd-3",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/8155e3b0f3826c0afdc679483b1e87ac/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-cd-4",
        title: "Te Rog",
        rank: 4,
        outboundUrl: "https://www.deezer.com/track/138338229",
        previewUrl: "stagebuddy://preview/trk-cd-4",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/41e93f9d088f3a09b69dba83105fd395/250x250-000000-80-0-0.jpg"
      },
      {
        id: "trk-cd-5",
        title: "Până la sânge",
        rank: 5,
        outboundUrl: "https://www.deezer.com/track/360936801",
        previewUrl: "stagebuddy://preview/trk-cd-5",
        coverUrl: "https://cdn-images.dzcdn.net/images/cover/10b0d031884b74b7574a1873fa51bf4b/250x250-000000-80-0-0.jpg"
      }
    ]
  }
};

const LIVE_CAMERAS: readonly LiveCamera[] = [
  {
    id: "cam-stage",
    kind: "stage",
    titleRo: "Camera scenă",
    titleEn: "Stage camera",
    viewers: 2400,
    isLive: true,
    streamUrl: "stagebuddy://stream/cam-stage"
  },
  {
    id: "cam-public",
    kind: "public",
    titleRo: "Camera public",
    titleEn: "Crowd camera",
    viewers: 1100,
    isLive: true,
    streamUrl: "stagebuddy://stream/cam-public"
  }
];

const LINEUP: readonly LineupEntry[] = [
  {
    id: "set-velea",
    artistName: "ALEX VELEA",
    startLabel: "22:45",
    endLabel: "23:30",
    bellArmed: false
  },
  {
    id: "set-mgk",
    artistName: "MGK",
    startLabel: "23:30",
    endLabel: "00:30",
    bellArmed: false
  },
  {
    id: "set-carlas",
    artistName: "CARLA'S DREAMS",
    startLabel: "00:30",
    endLabel: "01:30",
    bellArmed: false
  }
];

export class StageSandboxStore {
  private sentiment: SentimentSnapshot;
  private lineup: LineupEntry[];
  private readonly nowMs: number;

  constructor(nowMs = 0) {
    this.nowMs = nowMs;
    // Showcase LIVE artist is pre-seeded past quorum, skewed positive.
    this.sentiment = {
      upvotes: SENTIMENT_QUORUM + 12,
      downvotes: 9,
      viewerVote: null,
      status: "LIVE",
      visibility: "PUBLIC_BAR",
      ticketLinked: true
    };
    this.lineup = LINEUP.map((entry) => ({ ...entry }));
  }

  getLiveSet(): StageSet {
    return {
      id: "set-albert-nbn",
      artist: {
        id: "art-albert-nbn",
        name: "ALBERT NBN",
        cutoutUrl:
          "https://cdn-images.dzcdn.net/images/cover/222a129b7b9960817a5516a1aa7100a2/500x500-000000-80-0-0.jpg",
        bio: {
          bioRo: "Albert NBN aduce trap-ul românesc pe scena principală din Costinești.",
          bioEn: "Albert NBN brings Romanian trap to the Costinești main stage."
        }
      },
      stageNameRo: "SCENA PRINCIPALĂ",
      stageNameEn: "MAIN STAGE",
      startLabel: "21:30",
      endLabel: "22:30",
      progress: 0.42,
      status: "LIVE",
      votingVisibility: "PUBLIC_BAR",
      chips: HERO_CHIPS,
      weather: liveWeather(this.nowMs),
      requiredTier: 3
    };
  }

  getTopTracks(): readonly TopTrack[] {
    return TOP_TRACKS;
  }

  getSetById(setId: string): StageSet {
    const live = this.getLiveSet();
    if (setId === live.id) return live;
    const entry = ARTIST_CATALOG[setId];
    if (!entry) return live;
    return {
      ...live,
      id: setId,
      artist: entry.artist,
      startLabel: entry.startLabel,
      endLabel: entry.endLabel,
      progress: 0,
      status: "SCHEDULED",
      chips: entry.chips
    };
  }

  getTopTracksForSet(setId: string): readonly TopTrack[] {
    if (setId === "set-albert-nbn") return TOP_TRACKS;
    return ARTIST_CATALOG[setId]?.tracks ?? TOP_TRACKS;
  }

  getCarouselEntriesForSelected(selectedSetId: string): readonly LineupEntry[] {
    const live = this.getLiveSet();
    if (selectedSetId === live.id) {
      return this.getLineup();
    }
    return this.lineup.map((entry) =>
      entry.id === selectedSetId
        ? {
            id: live.id,
            artistName: live.artist.name,
            startLabel: live.startLabel,
            endLabel: live.endLabel,
            bellArmed: false,
            isLive: true
          }
        : { ...entry }
    );
  }

  getCameras(): readonly LiveCamera[] {
    return LIVE_CAMERAS;
  }

  getLineup(): readonly LineupEntry[] {
    return this.lineup.map((entry) => ({ ...entry }));
  }

  getSentiment(): SentimentSnapshot {
    return { ...this.sentiment };
  }

  getFanReliefBanner(): FanReliefBanner {
    const set = this.getLiveSet();
    return buildFanReliefBanner({ status: set.status, delayMinutes: 0 });
  }

  /** Toggle a vote through the same guard the UI uses; returns the decision. */
  castVote(choice: "up" | "down", msSinceLastVote = Number.POSITIVE_INFINITY): VoteDecision {
    const decision = evaluateVoteAttempt({
      ticketLinked: this.sentiment.ticketLinked,
      status: this.sentiment.status,
      msSinceStatusChange: 0,
      msSinceLastVote
    });
    if (decision.ok) {
      this.sentiment = applyVoteToggle(this.sentiment, choice);
    }
    return decision;
  }

  /** Arm or disarm a T-15m bell on a lineup entry. */
  toggleLineupBell(entryId: string): LineupEntry | null {
    const index = this.lineup.findIndex((item) => item.id === entryId);
    if (index === -1) return null;
    const current = this.lineup[index];
    if (!current) return null;
    const updated: LineupEntry = { ...current, bellArmed: !current.bellArmed };
    this.lineup[index] = updated;
    return { ...updated };
  }
}
