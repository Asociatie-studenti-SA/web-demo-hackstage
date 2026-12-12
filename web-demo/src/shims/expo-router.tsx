import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Pressable, Text, View } from "react-native";

export type RouteHref =
  | string
  | {
      readonly pathname: string;
      readonly params?: Readonly<Record<string, string | number | boolean | undefined>>;
    };

export interface BottomTabBarProps {
  readonly state: {
    readonly index: number;
    readonly routes: ReadonlyArray<{ readonly key: string; readonly name: string }>;
  };
  readonly descriptors?: Readonly<
    Record<string, { readonly options?: { readonly title?: string; readonly href?: string | null } }>
  >;
  readonly navigation?: {
    readonly navigate: (routeName: string) => void;
    readonly emit: (options: {
      readonly type: "tabPress" | "tabLongPress";
      readonly target: string;
      readonly canPreventDefault?: boolean;
    }) => { readonly defaultPrevented?: boolean };
  };
  readonly emitter?: {
    readonly emit: (options: {
      readonly type: "tabPress" | "tabLongPress";
      readonly target: string;
      readonly canPreventDefault?: boolean;
    }) => { readonly defaultPrevented?: boolean };
  };
  readonly navigateToTab?: (routeKey: string) => void;
  readonly insets?: {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  };
}

export interface RouteRegistry {
  readonly tabsLayout: React.ComponentType;
  readonly tabs: Readonly<Record<string, React.ComponentType>>;
  readonly modals: Readonly<Record<string, React.ComponentType>>;
}

let routeRegistry: RouteRegistry = {
  tabsLayout: () => null,
  tabs: {},
  modals: {},
};

export function registerExpoRouterRegistry(registry: RouteRegistry): void {
  routeRegistry = registry;
}

const MODAL_NAMES = new Set(["settings", "notifications", "friends", "vendor-scan"]);
const TAB_NAMES = new Set(["index", "map", "stage", "ranks", "food", "partners"]);

interface ParsedTarget {
  readonly kind: "tab" | "modal";
  readonly name: string;
  readonly pathname: string;
  readonly params: Record<string, string>;
}

function parseHref(href: RouteHref): ParsedTarget {
  let rawPath = typeof href === "string" ? href : href.pathname;
  const params: Record<string, string> = {};

  if (typeof href === "object" && href.params) {
    for (const [k, v] of Object.entries(href.params)) {
      if (v !== undefined) {
        params[k] = String(v);
      }
    }
  }

  rawPath = rawPath.replace(/^stagebuddy:\/\//i, "/");
  const [pathOnly = "/", queryString = ""] = rawPath.split("?");
  if (queryString) {
    const sp = new URLSearchParams(queryString);
    sp.forEach((value, key) => {
      params[key] = value;
    });
  }

  let cleaned = pathOnly.replace(/^\/+/, "").replace(/^(\(tabs\)\/)/, "");
  if (!cleaned || cleaned === "(tabs)" || cleaned === "index" || cleaned === "create") {
    if (cleaned === "create") {
      params.mode = params.mode ?? "create";
    }
    return { kind: "tab", name: "index", pathname: "/", params };
  }

  const head = cleaned.split("/")[0] ?? "index";
  if (MODAL_NAMES.has(head)) {
    return { kind: "modal", name: head, pathname: `/${head}`, params };
  }
  if (TAB_NAMES.has(head)) {
    return { kind: "tab", name: head, pathname: `/${head}`, params };
  }
  return { kind: "tab", name: "index", pathname: "/", params };
}

interface NavState {
  readonly activeTab: string;
  readonly modalStack: ReadonlyArray<{ readonly name: string; readonly params: Record<string, string> }>;
  readonly tabParams: Record<string, string>;
  readonly history: ReadonlyArray<ParsedTarget>;
}

interface RouterContextValue {
  readonly nav: NavState;
  readonly push: (href: RouteHref) => void;
  readonly replace: (href: RouteHref) => void;
  readonly navigate: (href: RouteHref) => void;
  readonly back: () => void;
  readonly canGoBack: () => boolean;
  readonly pathname: string;
  readonly segments: readonly string[];
  readonly params: Record<string, string>;
}

const RouterContext = createContext<RouterContextValue | null>(null);

function readInitialTargetFromHash(): ParsedTarget {
  if (typeof window === "undefined") {
    return parseHref("/");
  }
  const hash = window.location.hash.replace(/^#/, "");
  return hash ? parseHref(hash) : parseHref("/");
}

function syncHash(target: ParsedTarget): void {
  if (typeof window === "undefined") return;
  const qs = new URLSearchParams(target.params).toString();
  const nextHash = `#${target.pathname}${qs ? `?${qs}` : ""}`;
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, "", nextHash);
  }
  try {
    window.parent?.postMessage(
      { type: "stagebuddy:mobile-route", pathname: target.pathname, kind: target.kind },
      "*",
    );
  } catch {
    // Ignore cross-frame messaging errors
  }
}

export function Stack({
  children,
  screenOptions,
}: {
  readonly children?: React.ReactNode;
  readonly screenOptions?: { readonly contentStyle?: { readonly backgroundColor?: string } };
}): React.ReactElement {
  const initialTarget = useMemo(() => readInitialTargetFromHash(), []);
  const [nav, setNav] = useState<NavState>(() => ({
    activeTab: initialTarget.kind === "tab" ? initialTarget.name : "index",
    modalStack:
      initialTarget.kind === "modal"
        ? [{ name: initialTarget.name, params: initialTarget.params }]
        : [],
    tabParams: initialTarget.kind === "tab" ? initialTarget.params : {},
    history: [initialTarget],
  }));

  const applyTarget = useCallback((href: RouteHref, mode: "push" | "replace") => {
    const parsed = parseHref(href);
    syncHash(parsed);
    setNav((prev) => {
      const nextHistory =
        mode === "push" ? [...prev.history, parsed] : [...prev.history.slice(0, -1), parsed];
      if (parsed.kind === "modal") {
        const filtered = prev.modalStack.filter((m) => m.name !== parsed.name);
        return {
          ...prev,
          modalStack: [...filtered, { name: parsed.name, params: parsed.params }],
          history: nextHistory,
        };
      }
      return {
        activeTab: parsed.name,
        modalStack: [],
        tabParams: parsed.params,
        history: nextHistory,
      };
    });
  }, []);

  const back = useCallback(() => {
    setNav((prev) => {
      if (prev.modalStack.length > 0) {
        const nextModals = prev.modalStack.slice(0, -1);
        const top = nextModals[nextModals.length - 1];
        const fallbackPath = top
          ? parseHref(`/${top.name}`)
          : parseHref(prev.activeTab === "index" ? "/" : `/${prev.activeTab}`);
        syncHash(fallbackPath);
        return {
          ...prev,
          modalStack: nextModals,
        };
      }
      if (prev.history.length > 1) {
        const nextHistory = prev.history.slice(0, -1);
        const target = nextHistory[nextHistory.length - 1] ?? parseHref("/");
        syncHash(target);
        return {
          activeTab: target.kind === "tab" ? target.name : prev.activeTab,
          modalStack: target.kind === "modal" ? [{ name: target.name, params: target.params }] : [],
          tabParams: target.kind === "tab" ? target.params : prev.tabParams,
          history: nextHistory,
        };
      }
      return prev;
    });
  }, []);

  useEffect(() => {
    const onHash = () => {
      const target = readInitialTargetFromHash();
      applyTarget(
        { pathname: target.pathname, params: target.params },
        "replace",
      );
    };
    const onMsg = (event: MessageEvent) => {
      const data = event.data as { readonly type?: string; readonly href?: string } | null;
      if (data?.type === "stagebuddy:navigate-mobile" && typeof data.href === "string") {
        applyTarget(data.href, "push");
      }
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("message", onMsg);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("message", onMsg);
    };
  }, [applyTarget]);

  const topModal = nav.modalStack[nav.modalStack.length - 1] ?? null;
  const pathname = topModal
    ? `/${topModal.name}`
    : nav.activeTab === "index"
      ? "/"
      : `/${nav.activeTab}`;
  const segments = topModal ? [topModal.name] : ["(tabs)", nav.activeTab];
  const params = topModal ? topModal.params : nav.tabParams;

  const ctxValue = useMemo<RouterContextValue>(
    () => ({
      nav,
      push: (href) => applyTarget(href, "push"),
      replace: (href) => applyTarget(href, "replace"),
      navigate: (href) => applyTarget(href, "push"),
      back,
      canGoBack: () => nav.modalStack.length > 0 || nav.history.length > 1,
      pathname,
      segments,
      params,
    }),
    [applyTarget, back, nav, params, pathname, segments],
  );

  // Touch children to inspect screen declarations if needed while using registered components
  void children;
  const TabsLayoutComp = routeRegistry.tabsLayout;
  const ModalComp = topModal ? routeRegistry.modals[topModal.name] : null;
  const bg = screenOptions?.contentStyle?.backgroundColor ?? "#FFFFFF";

  return (
    <RouterContext.Provider value={ctxValue}>
      <View style={{ flex: 1, minHeight: 0, width: "100%", backgroundColor: bg, position: "relative" }}>
        <TabsLayoutComp />
        {ModalComp ? (
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 200,
              backgroundColor: bg,
            }}
          >
            <ModalComp />
          </View>
        ) : null}
      </View>
    </RouterContext.Provider>
  );
}

Stack.Screen = function StackScreen(_props: {
  readonly name: string;
  readonly options?: Record<string, unknown>;
}): React.ReactElement | null {
  return null;
};

interface TabScreenChildProps {
  readonly name: string;
  readonly options?: {
    readonly title?: string;
    readonly href?: string | null;
  };
}

export function Tabs({
  children,
  tabBar,
}: {
  readonly children?: React.ReactNode;
  readonly screenOptions?: Record<string, unknown>;
  readonly tabBar?: (props: BottomTabBarProps) => React.ReactNode;
}): React.ReactElement {
  const ctx = useContext(RouterContext);
  const activeTab = ctx?.nav.activeTab ?? "index";

  const screenList = useMemo(() => {
    const items: TabScreenChildProps[] = [];
    React.Children.forEach(children, (child) => {
      if (React.isValidElement<TabScreenChildProps>(child) && child.props?.name) {
        items.push(child.props);
      }
    });
    return items;
  }, [children]);

  const routes = useMemo(
    () => screenList.map((s) => ({ key: s.name, name: s.name })),
    [screenList],
  );
  const activeIndex = Math.max(
    0,
    routes.findIndex((r) => r.name === activeTab),
  );
  const descriptors = useMemo(() => {
    const map: Record<string, { readonly options?: TabScreenChildProps["options"] }> = {};
    for (const s of screenList) {
      map[s.name] = { options: s.options };
    }
    return map;
  }, [screenList]);

  const tabBarProps: BottomTabBarProps = useMemo(
    () => ({
      state: { index: activeIndex, routes },
      descriptors,
      navigation: {
        navigate: (name: string) => {
          ctx?.push(name === "index" ? "/" : `/${name}`);
        },
        emit: () => ({ defaultPrevented: false }),
      },
      insets: { top: 12, right: 0, bottom: 14, left: 0 },
    }),
    [activeIndex, ctx, descriptors, routes],
  );

  const ActiveScreen = routeRegistry.tabs[activeTab] ?? routeRegistry.tabs.index;

  return (
    <View style={{ flex: 1, minHeight: 0, width: "100%", position: "relative" }}>
      <View style={{ flex: 1, minHeight: 0, width: "100%" }}>
        {ActiveScreen ? (
          <ActiveScreen />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
            <Text>Route not found: {activeTab}</Text>
            <Pressable onPress={() => ctx?.replace("/")}>
              <Text>Go Home</Text>
            </Pressable>
          </View>
        )}
      </View>
      {tabBar ? tabBar(tabBarProps) : null}
    </View>
  );
}

Tabs.Screen = function TabsScreen(_props: TabScreenChildProps): React.ReactElement | null {
  return null;
};

export function Redirect({ href }: { readonly href: RouteHref }): React.ReactElement | null {
  const ctx = useContext(RouterContext);
  const didRunRef = useRef(false);
  useEffect(() => {
    if (didRunRef.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!didRunRef.current) {
        didRunRef.current = true;
        ctx?.replace(href);
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [ctx, href]);
  return null;
}

export function useRouter() {
  const ctx = useContext(RouterContext);
  return useMemo(
    () => ({
      push: (href: RouteHref) => ctx?.push(href),
      replace: (href: RouteHref) => ctx?.replace(href),
      navigate: (href: RouteHref) => ctx?.navigate(href),
      back: () => ctx?.back(),
      canGoBack: () => ctx?.canGoBack() ?? false,
    }),
    [ctx],
  );
}

export function usePathname(): string {
  const ctx = useContext(RouterContext);
  return ctx?.pathname ?? "/";
}

export function useSegments(): readonly string[] {
  const ctx = useContext(RouterContext);
  return ctx?.segments ?? ["(tabs)", "index"];
}

export function useLocalSearchParams<T extends Record<string, string | undefined>>(): T {
  const ctx = useContext(RouterContext);
  return (ctx?.params ?? {}) as T;
}

export function useFocusEffect(effect: () => void | (() => void)): void {
  useEffect(() => {
    const cleanup = effect();
    return () => {
      if (typeof cleanup === "function") {
        cleanup();
      }
    };
  }, [effect]);
}
