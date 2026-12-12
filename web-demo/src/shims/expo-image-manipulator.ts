export const SaveFormat = {
  JPEG: "jpeg",
  PNG: "png",
  WEBP: "webp",
} as const;

export async function manipulateAsync(
  uri: string,
  _actions: unknown[],
  _options?: unknown,
): Promise<{ readonly uri: string; readonly width: number; readonly height: number }> {
  return {
    uri,
    width: 960,
    height: 1280,
  };
}
