import React from "react";

export interface StatusBarProps {
  readonly style?: "auto" | "inverted" | "light" | "dark";
  readonly animated?: boolean;
  readonly hidden?: boolean;
}

export function StatusBar(_props: StatusBarProps): React.ReactElement | null {
  return null;
}

export default StatusBar;
