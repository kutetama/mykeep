import { AppState, Linking } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { ChatGptError } from "./chatgpt";
import type { ChatGptAuthorizeOptions } from "./chatgpt";

export interface ChatGptCallbackListener {
  // Older native modules can still finish through an explicit app return.
  callbackStatus?: () => "waiting" | "received" | "closed" | "idle";
  takeCallback: () => string | null;
}

/** Android's browser launch, app return, and OAuth callback are separate events. */
export async function waitForChatGptCallback(
  native: ChatGptCallbackListener,
  url: string,
  returnUri: string,
  checkpoint: () => void,
  options?: ChatGptAuthorizeOptions,
) {
  let interval: ReturnType<typeof setInterval> | undefined;
  let returnTimer: ReturnType<typeof setTimeout> | undefined;
  let removeAppState: (() => void) | undefined;
  let removeLink: (() => void) | undefined;
  let removeAbort: (() => void) | undefined;
  const deadline = Date.now() + 600_000;
  try {
    return await new Promise<string>((resolve, reject) => {
      let settled = false;
      let leftApp = false;
      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        reject(new ChatGptError(message));
      };
      const take = () => {
        try {
          const callback = native.takeCallback();
          if (!callback) {
            fail(
              "승인 결과가 앱에 도착하지 않았습니다. 브라우저의 ChatGPT 승인이 끝났는지 확인한 뒤 다시 연결해 주세요. (CG-A2)",
            );
            return;
          }
          settled = true;
          resolve(callback);
        } catch (error) {
          settled = true;
          reject(error);
        }
      };
      const poll = () => {
        if (settled) return;
        try {
          checkpoint();
          if (options?.signal.aborted) {
            fail("ChatGPT 연결을 취소했습니다. (CG-A5)");
            return;
          }
          const status = native.callbackStatus?.();
          if (status === "received") {
            take();
          } else if (Date.now() >= deadline) {
            fail(
              "10분 동안 ChatGPT 승인 결과가 도착하지 않아 연결을 중지했습니다. 다시 연결해 주세요. (CG-A4)",
            );
          } else if (status === "closed" || status === "idle") {
            fail(
              "로그인 응답을 받을 수 없어 연결을 중지했습니다. 다시 연결해 주세요. (CG-A3)",
            );
          }
        } catch (error) {
          settled = true;
          reject(error);
        }
      };
      const returned = () => {
        poll();
        if (settled || returnTimer) return;
        // A foreground event can beat the loopback thread by a few frames.
        returnTimer = setTimeout(() => {
          poll();
          if (!settled) take();
        }, 1200);
      };
      const appState = AppState.addEventListener("change", (state) => {
        if (state !== "active") leftApp = true;
        else if (leftApp) returned();
      });
      removeAppState = () => appState.remove();
      const link = Linking.addEventListener("url", (event) => {
        // The deep link is only a wakeup; never accept it as an OAuth result.
        if (event.url === returnUri) returned();
      });
      removeLink = () => link.remove();
      options?.signal.addEventListener("abort", poll);
      removeAbort = () => options?.signal.removeEventListener("abort", poll);
      interval = setInterval(poll, 500);
      poll();
      if (settled) return;
      // Avoid Expo's Android auth-session promise: its global redirect handler
      // can outlive the native callback when the browser never reports a return.
      void WebBrowser.openBrowserAsync(url).then(
        (result) => {
          poll();
          if (settled) return;
          if (result.type === "opened") options?.onWaiting();
          else returned();
        },
        () => {
          poll();
          fail(
            "ChatGPT 로그인 브라우저를 열지 못했습니다. 다시 시도해 주세요. (CG-A1)",
          );
        },
      );
    });
  } finally {
    clearInterval(interval);
    clearTimeout(returnTimer);
    removeAppState?.();
    removeLink?.();
    removeAbort?.();
  }
}
