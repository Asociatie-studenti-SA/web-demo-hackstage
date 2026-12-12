import React, { forwardRef, useState } from "react";
import { FlatList, type FlatListProps } from "react-native";

export interface FlashListProps<T> extends FlatListProps<T> {
  readonly estimatedItemSize?: number;
  readonly overrideItemLayout?: unknown;
  readonly drawDistance?: number;
}

function FlashListInner<T>(
  props: FlashListProps<T>,
  ref: React.ForwardedRef<FlatList<T>>,
): React.ReactElement {
  const {
    estimatedItemSize: _estimatedItemSize,
    overrideItemLayout: _overrideItemLayout,
    drawDistance: _drawDistance,
    ...rest
  } = props;
  return <FlatList ref={ref} {...rest} />;
}

export const FlashList = forwardRef(FlashListInner) as <T>(
  props: FlashListProps<T> & { readonly ref?: React.Ref<FlatList<T>> },
) => React.ReactElement;

export function useLayoutState<T>(initialState: T | (() => T)): [T, React.Dispatch<React.SetStateAction<T>>] {
  return useState<T>(initialState);
}
