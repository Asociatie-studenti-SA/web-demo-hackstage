export const cacheDirectory = "file:///browser-cache/";

export const Paths = {
  cache: { uri: cacheDirectory },
};

export async function getInfoAsync(
  fileUri: string,
): Promise<{ readonly exists: boolean; readonly size: number; readonly uri: string }> {
  return {
    exists: true,
    size: 128 * 1024,
    uri: fileUri,
  };
}

export async function downloadAsync(
  _remoteUrl: string,
  fileUri: string,
): Promise<{ readonly uri: string; readonly status: number }> {
  return {
    uri: fileUri,
    status: 200,
  };
}

export const File = {
  async downloadFileAsync(
    _url: string,
    destination: string,
  ): Promise<{ readonly uri: string }> {
    return { uri: destination };
  },
};
