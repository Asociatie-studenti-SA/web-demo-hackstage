export const ImpactFeedbackStyle = {
  Light: "light",
  Medium: "medium",
  Heavy: "heavy",
  Soft: "soft",
  Rigid: "rigid",
} as const;

export const NotificationFeedbackType = {
  Success: "success",
  Warning: "warning",
  Error: "error",
} as const;

export const AndroidHaptics = {
  Clock_Tick: "clock_tick",
  Context_Click: "context_click",
  Virtual_Key: "virtual_key",
  Confirm: "confirm",
  Reject: "reject",
} as const;

export async function selectionAsync(): Promise<void> {}
export async function impactAsync(_style?: string): Promise<void> {}
export async function notificationAsync(_type?: string): Promise<void> {}
export async function performAndroidHapticsAsync(_type?: string): Promise<void> {}
