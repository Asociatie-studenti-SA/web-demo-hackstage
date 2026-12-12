export async function isAvailableAsync(): Promise<boolean> {
  return true;
}

export async function shareAsync(
  url: string,
  options?: { readonly mimeType?: string; readonly UTI?: string; readonly dialogTitle?: string },
): Promise<void> {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      await navigator.share({
        title: options?.dialogTitle ?? "StageBuddy",
        text: options?.dialogTitle ?? "StageBuddy export",
        url: url.startsWith("http") ? url : undefined,
      });
    }
  } catch {
    // User canceled or Web Share unsupported in headless context
  }
}
