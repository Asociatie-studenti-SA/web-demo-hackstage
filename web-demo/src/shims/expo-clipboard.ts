let lastClipboard = "";

export async function setStringAsync(text: string): Promise<boolean> {
  lastClipboard = text;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
  } catch {
    // Non-fatal in restricted/automated browser contexts
  }
  return true;
}

export async function getStringAsync(): Promise<string> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      return await navigator.clipboard.readText();
    }
  } catch {
    // Fallback to in-memory copy
  }
  return lastClipboard;
}
