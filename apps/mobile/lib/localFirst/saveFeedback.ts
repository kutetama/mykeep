import { useSyncExternalStore } from "react";
import { localGeneration } from "./store";

interface SavedFeedback {
  id: string;
  generation: number;
  message: string;
}
let current: SavedFeedback | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export function dismissSaveFeedback() {
  clearTimeout(timer);
  current = null;
  listeners.forEach((listener) => listener());
}
// Call only after a successful local write, never for a pending capture/AI job.
// Ephemeral: never persisted or shown to a different account; expires in 6s.
export function showSaveFeedback(id: string, message: string) {
  clearTimeout(timer);
  current = { id, message, generation: localGeneration() };
  listeners.forEach((listener) => listener());
  timer = setTimeout(dismissSaveFeedback, 6000);
}
export function useSaveFeedback(id?: string) {
  return useSyncExternalStore(subscribe, () =>
    current &&
    (id === undefined || current.id === id) &&
    current.generation === localGeneration()
      ? current
      : null,
  );
}
