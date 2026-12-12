const urlListeners = new Set<(event: { url: string }) => void>();

export async function getInitialURL(): Promise<string | null> {
  return null;
}

export function addEventListener(
  type: "url",
  handler: (event: { url: string }) => void,
): { remove: () => void } {
  if (type === "url") {
    urlListeners.add(handler);
  }
  return {
    remove: () => {
      urlListeners.delete(handler);
    },
  };
}

export async function openURL(url: string): Promise<boolean> {
  if (url.startsWith("stagebuddy://")) {
    for (const listener of urlListeners) {
      listener({ url });
    }
    return true;
  }
  if (typeof window !== "undefined" && /^https?:\/\//i.test(url)) {
    window.open(url, "_blank", "noopener,noreferrer");
    return true;
  }
  return true;
}

export async function canOpenURL(_url: string): Promise<boolean> {
  return true;
}
