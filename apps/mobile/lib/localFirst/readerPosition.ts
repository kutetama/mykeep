import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useFocusEffect } from "expo-router";
import { localGeneration, localSetting, setLocalSetting } from "./store";
import { RECENT_READING } from "./libraryTools";
import type { ReaderVersion } from "./libraryTools";

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

export function useLocalReaderPosition(
  id: string,
  version: ReaderVersion,
  canResume: boolean,
) {
  const generation = localGeneration();
  const [initialVersion] = useState(version);
  const session = useMemo(() => {
    const keyFor = (mode: ReaderVersion) =>
      mode === "original" ? `reading:${id}` : `reading:${id}:translation`;
    let mode = initialVersion;
    const stored = Number(localSetting(keyFor(mode)) ?? 0);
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
        setLocalSetting(keyFor(mode), String(latest));
        saved = latest;
        if (canResume && latest > 40) {
          const entry = JSON.stringify({ id, version: mode });
          if (localSetting(RECENT_READING) !== entry)
            setLocalSetting(RECENT_READING, entry);
        }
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
      changeVersion(next: ReaderVersion) {
        if (mode === next) return;
        pause();
        mode = next;
      },
    };
  }, [id, generation, initialVersion, canResume]);
  useEffect(() => session.changeVersion(version), [session, version]);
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
