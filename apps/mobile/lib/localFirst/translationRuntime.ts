import { useSyncExternalStore } from "react";
import {
  AppRegistry,
  AppState,
  PermissionsAndroid,
  Platform,
} from "react-native";
import { requireOptionalNativeModule } from "expo";
import { randomUUID } from "expo-crypto";
import {
  localAccount,
  localGeneration,
  localSetting,
  setLocalSetting,
  useLocalSetting,
} from "./store";
import {
  TranslationInterrupted,
  TranslationTaskQueue,
} from "./translationTasks";
import type { TranslationLease } from "./translationTasks";

interface NativeTranslation {
  start(token: string): boolean;
  update(token: string, message: string): void;
  running(token: string): boolean;
  finish(token: string, completed: number, failed: number): void;
}
let current: { generation: number; queue: TranslationTaskQueue } | undefined;
async function startBackground(): Promise<TranslationLease> {
  const generation = localGeneration();
  const token = randomUUID();
  const native =
    Platform.OS === "android"
      ? requireOptionalNativeModule<NativeTranslation>("MykeepTranslation")
      : null;
  if (
    Platform.OS === "android" &&
    Number(Platform.Version) >= 33 &&
    AppState.currentState === "active"
  ) {
    try {
      if (
        !(await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        )) &&
        generation === localGeneration() &&
        !localSetting("translationNotificationAsked")
      ) {
        setLocalSetting("translationNotificationAsked", "true");
        await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
      }
    } catch {
      /* Denying notifications does not prohibit an Android foreground service. */
    }
  }
  if (generation !== localGeneration() || !localAccount())
    throw new TranslationInterrupted("계정이 변경되어 번역을 중지했습니다.");
  if (native && !native.start(token))
    throw new Error(
      "백그라운드 번역을 시작하지 못했습니다. 앱을 연 상태에서 다시 시도해 주세요.",
    );
  return {
    update: (message) => native?.update(token, message),
    check: () => {
      if (native ? !native.running(token) : AppState.currentState !== "active")
        throw new TranslationInterrupted(
          "시스템이 번역 작업을 중지했습니다. 글을 열어 다시 시도해 주세요.",
        );
    },
    finish: (completed, failed) => native?.finish(token, completed, failed),
  };
}
export function translationQueue() {
  const generation = localGeneration();
  if (!localAccount()) {
    current?.queue.close();
    current = undefined;
    throw new Error("Google 로그인이 필요합니다.");
  }
  if (current?.generation !== generation) {
    current?.queue.close();
    current = {
      generation,
      queue: new TranslationTaskQueue(
        localSetting("translationTasks"),
        (tasks) => {
          if (localGeneration() === generation && localAccount())
            setLocalSetting("translationTasks", JSON.stringify(tasks));
        },
        startBackground,
      ),
    };
  }
  return current.queue;
}
export function reconcileTranslationAccount() {
  if (current && current.generation !== localGeneration()) {
    current.queue.close();
    current = undefined;
  }
  if (localAccount()) translationQueue();
}
export function useTranslationTasks() {
  // Also reselect the queue when the account changes without any job event.
  useLocalSetting("translationTasks");
  const queue = localAccount() ? translationQueue() : undefined;
  return useSyncExternalStore(
    queue?.subscribe ?? (() => () => undefined),
    queue?.snapshot ?? (() => EMPTY),
  );
}
const EMPTY: ReturnType<TranslationTaskQueue["snapshot"]> = [];
// A live headless task keeps RN timers/network callbacks active after onHostPause.
// It never restores credentials or starts inference after a process restart.
AppRegistry.registerHeadlessTask("MykeepTranslation", () => async () => {
  await current?.queue.idle();
});
