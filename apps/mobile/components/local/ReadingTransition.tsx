import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Animated, Easing } from "react-native";
import { useReducedMotion } from "@/lib/useReducedMotion";

// Keep the same native scroll view and markdown tree. Only an actual language
// change gets feedback; progress updates and stored revisions do not replay it.
export function ReadingTransition({
  translated,
  children,
}: {
  translated: boolean;
  children?: ReactNode;
}) {
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  const previous = useRef(translated);
  useLayoutEffect(() => {
    const changed = previous.current !== translated;
    previous.current = translated;
    opacity.stopAnimation();
    opacity.setValue(1);
    if (!changed || reduced) return;
    opacity.setValue(0.72);
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [translated, reduced, opacity]);
  return <Animated.View style={{ flex: 1, opacity }}>{children}</Animated.View>;
}
