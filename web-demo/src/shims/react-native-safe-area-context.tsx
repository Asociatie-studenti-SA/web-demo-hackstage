import React, { createContext, useContext } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

export interface EdgeInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

const DEFAULT_INSETS: EdgeInsets = {
  top: 12,
  right: 0,
  bottom: 14,
  left: 0,
};

const SafeAreaContext = createContext<EdgeInsets>(DEFAULT_INSETS);

export function SafeAreaProvider({
  children,
  initialInsets = DEFAULT_INSETS,
}: {
  readonly children: React.ReactNode;
  readonly initialInsets?: EdgeInsets;
}): React.ReactElement {
  return (
    <SafeAreaContext.Provider value={initialInsets}>
      <View style={{ flex: 1, minHeight: 0, width: "100%" }}>{children}</View>
    </SafeAreaContext.Provider>
  );
}

export function SafeAreaView({
  children,
  style,
  edges,
}: {
  readonly children?: React.ReactNode;
  readonly style?: StyleProp<ViewStyle>;
  readonly edges?: readonly ("top" | "right" | "bottom" | "left")[];
}): React.ReactElement {
  const insets = useContext(SafeAreaContext);
  const applyAll = !edges || edges.length === 0;
  const paddingStyle: ViewStyle = {
    paddingTop: applyAll || edges.includes("top") ? insets.top : 0,
    paddingBottom: applyAll || edges.includes("bottom") ? insets.bottom : 0,
    paddingLeft: applyAll || edges.includes("left") ? insets.left : 0,
    paddingRight: applyAll || edges.includes("right") ? insets.right : 0,
  };
  return <View style={[{ flex: 1, minHeight: 0 }, paddingStyle, style]}>{children}</View>;
}

export function useSafeAreaInsets(): EdgeInsets {
  return useContext(SafeAreaContext);
}
