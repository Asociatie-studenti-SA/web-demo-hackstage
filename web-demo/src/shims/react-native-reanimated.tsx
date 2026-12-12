import React, { useEffect, useRef, useState } from "react";
import { Animated as RNAnimated, Image, ScrollView, Text, View } from "react-native";

export const ReduceMotion = {
  System: "system",
  Always: "always",
  Never: "never",
} as const;

interface SharedValue<T> {
  value: T;
  _subscribe: (fn: () => void) => () => void;
}

interface AnimationCommand {
  readonly __isReanimatedCommand: true;
  readonly target: number;
  readonly durationMs: number;
  readonly repeatCount: number;
  readonly reverse: boolean;
}

let activeTracker: Set<SharedValue<unknown>> | null = null;

export function useSharedValue<T>(initialValue: T): SharedValue<T> {
  const ref = useRef<SharedValue<T> | null>(null);
  if (!ref.current) {
    let rawValue = initialValue;
    const subscribers = new Set<() => void>();
    let rafId: number | null = null;

    const notify = () => {
      for (const fn of subscribers) {
        fn();
      }
    };

    const stopAnim = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const runCommand = (cmd: AnimationCommand) => {
      stopAnim();
      const startVal = typeof rawValue === "number" ? rawValue : 0;
      const startTime = performance.now();
      let cyclesDone = 0;
      let forward = true;
      let from = startVal;
      let to = cmd.target;

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const duration = Math.max(16, cmd.durationMs);
        const totalCycle = Math.floor(elapsed / duration);
        const t = Math.min(1, (elapsed % duration) / duration);

        if (cmd.repeatCount > 0 && totalCycle >= cmd.repeatCount) {
          rawValue = (cmd.reverse && cmd.repeatCount % 2 === 0 ? startVal : cmd.target) as T;
          notify();
          rafId = null;
          return;
        }

        if (totalCycle > cyclesDone) {
          cyclesDone = totalCycle;
          if (cmd.reverse) {
            forward = totalCycle % 2 === 0;
            from = forward ? startVal : cmd.target;
            to = forward ? cmd.target : startVal;
          }
        }

        rawValue = (from + (to - from) * t) as T;
        notify();
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    };

    ref.current = {
      get value() {
        if (activeTracker) {
          activeTracker.add(ref.current as SharedValue<unknown>);
        }
        return rawValue;
      },
      set value(next: T | AnimationCommand) {
        if (
          next &&
          typeof next === "object" &&
          "__isReanimatedCommand" in next &&
          (next as AnimationCommand).__isReanimatedCommand
        ) {
          runCommand(next as AnimationCommand);
          return;
        }
        stopAnim();
        rawValue = next as T;
        notify();
      },
      _subscribe(fn) {
        subscribers.add(fn);
        return () => {
          subscribers.delete(fn);
          if (subscribers.size === 0) {
            stopAnim();
          }
        };
      },
    };
  }
  return ref.current;
}

export function withTiming(
  toValue: number,
  config?: { readonly duration?: number },
): number {
  return {
    __isReanimatedCommand: true,
    target: toValue,
    durationMs: config?.duration ?? 250,
    repeatCount: 1,
    reverse: false,
  } as unknown as number;
}

export function withSpring(toValue: number, _config?: Record<string, unknown>): number {
  return {
    __isReanimatedCommand: true,
    target: toValue,
    durationMs: 180,
    repeatCount: 1,
    reverse: false,
  } as unknown as number;
}

export function withRepeat(
  animation: number,
  numberOfReps = 2,
  reverse = false,
): number {
  const base = animation as unknown as Partial<AnimationCommand>;
  return {
    __isReanimatedCommand: true,
    target: typeof base.target === "number" ? base.target : 1,
    durationMs: typeof base.durationMs === "number" ? base.durationMs : 250,
    repeatCount: numberOfReps,
    reverse,
  } as unknown as number;
}

export function withSequence(...animations: number[]): number {
  return animations[animations.length - 1] ?? 0;
}

export function useAnimatedStyle<T extends Record<string, unknown>>(updater: () => T): T {
  const [, setTick] = useState(0);
  const trackedRef = useRef<Set<SharedValue<unknown>>>(new Set());

  const prevTracker = activeTracker;
  const currentSet = new Set<SharedValue<unknown>>();
  activeTracker = currentSet;
  let evaluated: T;
  try {
    evaluated = updater();
  } finally {
    activeTracker = prevTracker;
  }

  trackedRef.current = currentSet;

  useEffect(() => {
    const unsubs: Array<() => void> = [];
    for (const sv of trackedRef.current) {
      unsubs.push(sv._subscribe(() => setTick((t) => (t + 1) % 1_000_000)));
    }
    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [trackedRef.current.size]);

  return evaluated;
}

const Animated = {
  View,
  Text,
  Image,
  ScrollView,
  createAnimatedComponent: <P,>(Comp: React.ComponentType<P>) => Comp,
  Value: RNAnimated.Value,
};

export default Animated;
