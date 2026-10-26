import { useCallback } from "react";
import { BackHandler, Platform } from "react-native";
import { useFocusEffect, usePathname } from "expo-router";
import { returnToLocalLibrary } from "@/lib/localFirst/navigation";

export function LocalBackNavigation() {
  const pathname = usePathname();
  useFocusEffect(
    useCallback(() => {
      if (
        Platform.OS !== "android" ||
        (pathname !== "/local" && !pathname.startsWith("/local/"))
      )
        return;
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          if (pathname === "/local" || pathname === "/local/")
            BackHandler.exitApp();
          else returnToLocalLibrary();
          return true;
        },
      );
      return () => subscription.remove();
    }, [pathname]),
  );
  return null;
}
