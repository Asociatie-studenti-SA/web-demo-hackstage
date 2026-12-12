export async function requestMediaLibraryPermissionsAsync(): Promise<{ readonly granted: boolean }> {
  return { granted: true };
}

export async function launchImageLibraryAsync(options?: {
  readonly mediaTypes?: readonly string[];
}): Promise<{
  readonly canceled: boolean;
  readonly assets: ReadonlyArray<{
    readonly uri: string;
    readonly fileSize: number;
    readonly duration: number;
    readonly width: number;
    readonly height: number;
  }>;
}> {
  const isVideo = options?.mediaTypes?.includes("videos");
  if (isVideo) {
    return {
      canceled: false,
      assets: [
        {
          uri: "https://cdn.stagebuddy.ro/demo/picked-crowd-drop.mp4",
          fileSize: 9_400_000,
          duration: 15_000,
          width: 1080,
          height: 1920,
        },
      ],
    };
  }
  return {
    canceled: false,
    assets: [
      {
        uri: "https://cdn.stagebuddy.ro/demo/picked-meal-photo.jpg",
        fileSize: 185_000,
        duration: 0,
        width: 960,
        height: 1280,
      },
    ],
  };
}
