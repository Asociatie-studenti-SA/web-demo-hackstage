import React from "react";
import { createRoot } from "react-dom/client";
import { registerExpoRouterRegistry } from "../shims/expo-router.tsx";

import RootLayout from "../../../apps/mobile/app/_layout.tsx";
import TabsLayout from "../../../apps/mobile/app/(tabs)/_layout.tsx";
import IndexTab from "../../../apps/mobile/app/(tabs)/index.tsx";
import MapTab from "../../../apps/mobile/app/(tabs)/map.tsx";
import StageTab from "../../../apps/mobile/app/(tabs)/stage.tsx";
import RanksTab from "../../../apps/mobile/app/(tabs)/ranks.tsx";
import FoodTab from "../../../apps/mobile/app/(tabs)/food.tsx";
import PartnersTab from "../../../apps/mobile/app/(tabs)/partners.tsx";
import SettingsModal from "../../../apps/mobile/app/settings.tsx";
import NotificationsModal from "../../../apps/mobile/app/notifications.tsx";
import FriendsModal from "../../../apps/mobile/app/friends.tsx";
import VendorScanModal from "../../../apps/mobile/app/vendor-scan.tsx";

registerExpoRouterRegistry({
  tabsLayout: TabsLayout,
  tabs: {
    index: IndexTab,
    map: MapTab,
    stage: StageTab,
    ranks: RanksTab,
    food: FoodTab,
    partners: PartnersTab,
  },
  modals: {
    settings: SettingsModal,
    notifications: NotificationsModal,
    friends: FriendsModal,
    "vendor-scan": VendorScanModal,
  },
});

if (typeof window !== "undefined") {
  window.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as {
      readonly type?: string;
      readonly role?: string;
      readonly preserveRoute?: boolean;
    } | null;
    if (data?.type === "stagebuddy:set-demo-role" && typeof data.role === "string") {
      try {
        const key = "stagebuddy_app_state_v1";
        const existing = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
        const prevClaims = (existing.ticketClaims as Record<string, unknown> | undefined) ?? {};
        existing.ticketClaims = {
          ...prevClaims,
          ticket_id: data.role === "attendee" ? null : "tkt_demo_ops",
          ticket_tier: data.role === "attendee" ? null : "VIP",
          is_adult_18_plus: data.role !== "attendee",
          age_tier: data.role === "attendee" ? "MINOR_OR_UNVERIFIED" : "18_PLUS_VERIFIED",
          parental_consent_ok: true,
          app_role: data.role,
        };
        window.localStorage.setItem(key, JSON.stringify(existing));
        if (!data.preserveRoute) {
          window.location.hash = data.role === "wbt_ops" ? "#/vendor-scan" : "#/";
        }
        window.location.reload();
      } catch {
        // Ignore storage errors
      }
    }
  });
}

class MobileErrorBoundary extends React.Component<
  { readonly children: React.ReactNode },
  { readonly error: Error | null }
> {
  constructor(props: { readonly children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: 20,
            fontFamily: "system-ui, sans-serif",
            color: "#111827",
            background: "#FFFFFF",
            height: "100%",
            overflow: "auto",
          }}
        >
          <h2 style={{ color: "#DF2349", marginTop: 0 }}>Mobile Preview Error</h2>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{this.state.error.message}</pre>
          <button
            type="button"
            onClick={() => {
              this.setState({ error: null });
              window.location.hash = "#/";
            }}
            style={{
              padding: "8px 14px",
              borderRadius: 999,
              border: 0,
              background: "#9428AA",
              color: "#FFFFFF",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Reset to Home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <MobileErrorBoundary>
        <RootLayout />
      </MobileErrorBoundary>
    </React.StrictMode>,
  );
}
