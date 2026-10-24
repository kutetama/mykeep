import { useCallback, useEffect, useMemo } from "react";
import { AppState } from "react-native";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useFocusEffect } from "expo-router";
import { localGeneration, localSetting, setLocalSetting } from "./store";

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

export function useLocalReaderPosition(id: string) {
  const generation = localGeneration();
  const session = useMemo(() => {
    const key = `reading:${id}`;
    const stored = Number(localSetting(key) ?? 0);
    const initial = Number.isFinite(stored) ? Math.max(0, stored) : 0;
    let latest = initial;
    let saved = initial;
    let touched = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function flush() {
      clearTimeout(timer);
      timer = undefined;
      if (generation !== localGeneration() || latest === saved) return;
      try {
        setLocalSetting(key, String(latest));
        saved = latest;
      } catch {
        // Position writes must not interrupt reading. Retry at the next boundary.
      }
    }
    function track(event: ScrollEvent) {
      if (!touched || generation !== localGeneration()) return;
      const y = event.nativeEvent.contentOffset.y;
      if (!Number.isFinite(y)) return;
      const next = Math.max(0, y);
      if (next === latest) return;
      latest = next;
      clearTimeout(timer);
      // Keep frame callbacks to an in-memory update; save once scrolling is idle.
      timer = setTimeout(flush, 400);
    }
    function pause() {
      flush();
      touched = false;
    }
    const finish = (event: ScrollEvent) => {
      touched = true;
      track(event);
      flush();
    };
    return {
      // This object stays fixed for the reading session, including rerenders.
      contentOffset: { x: 0, y: initial },
      onScrollBeginDrag: () => {
        touched = true;
      },
      onScroll: track,
      onScrollEndDrag: finish,
      onMomentumScrollEnd: finish,
      pause,
    };
  }, [id, generation]);
  useFocusEffect(useCallback(() => session.pause, [session]));
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") session.pause();
    });
    return () => {
      listener.remove();
      session.pause();
    };
  }, [session]);
  return session;
}
