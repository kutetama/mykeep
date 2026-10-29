import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

// Start still until the OS preference is known, including on query failure.
export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    let changed = false;
    const listener = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (value) => {
        changed = true;
        if (active) setReduced(value);
      },
    );
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active && !changed) setReduced(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      listener.remove();
    };
  }, []);
  return reduced;
}
