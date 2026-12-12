let currentBrightness = 0.72;

export async function getBrightnessAsync(): Promise<number> {
  return currentBrightness;
}

export async function setBrightnessAsync(value: number): Promise<void> {
  if (Number.isFinite(value)) {
    currentBrightness = Math.max(0, Math.min(1, value));
  }
}

export async function restoreSystemBrightnessAsync(): Promise<void> {
  currentBrightness = 0.72;
}
