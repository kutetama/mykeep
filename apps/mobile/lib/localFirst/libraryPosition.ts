import { useCallback, useEffect, useMemo } from "react";
import { AppState } from "react-native";
import type {
  FlatList,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import { useFocusEffect } from "expo-router";
import type { LocalRecord } from "./model";
import {
  localAccount,
  localGeneration,
  localSetting,
  setLocalSetting,
} from "./store";

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

export function useLibraryPosition(view: string) {
  const account = localAccount();
  const generation = localGeneration();
  const session = useMemo(() => {
    // Each keyed list owns its ref. A delayed native event from an old view
    // must never scroll the replacement list through a shared ref.
    const list: { current: FlatList<LocalRecord> | null } = { current: null };
    // The reading namespace does not notify the record/settings subscribers.
    const key = `reading:library:${view}`;
    const stored = Number(localSetting(key) ?? 0);
    const initial = Number.isFinite(stored) ? Math.max(0, stored) : 0;
    let latest = initial;
    let saved = initial;
    let touched = false;
    let disposed = false;
    let focused = true;
    let foreground = true;
    let restoring = initial > 0;
    let height = 0;
    let contentHeight = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const current = () =>
      !disposed &&
      !!account &&
      account === localAccount() &&
      generation === localGeneration();
    const interactive = () => current() && focused && foreground;
    function flush() {
      clearTimeout(timer);
      timer = undefined;
      if (!current() || latest === saved) return;
      try {
        setLocalSetting(key, String(latest));
        saved = latest;
      } catch {
        // A failed position write must never prevent opening or reading a clip.
      }
    }
    function restore() {
      if (!interactive() || !restoring || !height || !contentHeight) return;
      const maximum = Math.max(0, contentHeight - height);
      list.current?.scrollToOffset({
        offset: Math.min(initial, maximum),
        animated: false,
      });
      // Virtualized content can grow after the first layout. Keep the target
      // until enough rows are measured, or the user starts their own scroll.
      if (maximum >= initial) restoring = false;
    }
    function track(event: ScrollEvent) {
      if (!touched || !interactive()) return;
      const y = event.nativeEvent.contentOffset.y;
      if (!Number.isFinite(y)) return;
      latest = Math.max(0, y);
      clearTimeout(timer);
      timer = setTimeout(flush, 400);
    }
    function pause() {
      flush();
      touched = false;
    }
    const finish = (event: ScrollEvent) => {
      track(event);
      flush();
    };
    return {
      list,
      contentOffset: { x: 0, y: initial },
      onLayout: (event: LayoutChangeEvent) => {
        if (!current()) return;
        height = event.nativeEvent.layout.height;
        restore();
      },
      onContentSizeChange: (_width: number, nextHeight: number) => {
        if (!current()) return;
        contentHeight = nextHeight;
        restore();
      },
      onScrollBeginDrag: () => {
        if (!interactive()) return;
        restoring = false;
        touched = true;
      },
      onScroll: track,
      onScrollEndDrag: finish,
      onMomentumScrollEnd: finish,
      pause,
      focus: () => {
        focused = true;
        restore();
      },
      blur: () => {
        pause();
        focused = false;
      },
      setForeground: (active: boolean) => {
        if (!active) pause();
        foreground = active;
        if (active) restore();
      },
      activate: () => {
        // React StrictMode may replay this session's effect setup/cleanup.
        disposed = false;
        restore();
      },
      dispose: () => {
        pause();
        disposed = true;
      },
    };
  }, [account, generation, view]);
  useFocusEffect(
    useCallback(() => {
      session.focus();
      return session.blur;
    }, [session]),
  );
  useEffect(() => {
    session.activate();
    const listener = AppState.addEventListener("change", (state) => {
      session.setForeground(state === "active");
    });
    return () => {
      listener.remove();
      session.dispose();
    };
  }, [session]);
  return session;
}
