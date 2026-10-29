import { useEffect, useState } from "react";
import { Animated, Easing } from "react-native";
import { Check, X } from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { useReducedMotion } from "@/lib/useReducedMotion";
import {
  dismissSaveFeedback,
  useSaveFeedback,
} from "@/lib/localFirst/saveFeedback";
import { IconButton, LocalIcon } from "./LocalUI";

export function SaveFeedback({ id }: { id: string }) {
  const notice = useSaveFeedback(id);
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    opacity.stopAnimation();
    opacity.setValue(1);
    if (!notice || reduced) return;
    opacity.setValue(0.6);
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [notice, reduced, opacity]);
  if (!notice) return null;
  return (
    <Animated.View
      style={{ opacity }}
      className="min-h-12 flex-row items-center gap-2 border-t border-border bg-background pl-6 pr-2"
    >
      <LocalIcon icon={Check} active size={18} />
      <Text
        accessibilityLiveRegion="polite"
        className="flex-1 text-sm text-foreground"
      >
        {notice.message}
      </Text>
      <IconButton
        icon={X}
        label="저장 안내 닫기"
        onPress={dismissSaveFeedback}
      />
    </Animated.View>
  );
}
