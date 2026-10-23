"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/settings/SettingsPage";

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}
const MobileContext = createContext<{
  installed: boolean;
  prompt: InstallPrompt | null;
  clearPrompt: () => void;
}>({ installed: false, prompt: null, clearPrompt: () => undefined });

export function MobileAppProvider({ children }: { children: React.ReactNode }) {
  const [installed, setInstalled] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone)");
    const update = () =>
      setInstalled(
        display.matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone ===
            true,
      );
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    update();
    display.addEventListener("change", update);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (window.isSecureContext && "serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register("/mobile-worker.js", { scope: "/", updateViaCache: "none" })
        .catch(() => undefined);
    }
    return () => {
      display.removeEventListener("change", update);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return (
    <MobileContext.Provider
      value={{ installed, prompt, clearPrompt: () => setPrompt(null) }}
    >
      {children}
    </MobileContext.Provider>
  );
}

export function MobileInstall() {
  const { installed, prompt, clearPrompt } = useContext(MobileContext);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <SettingsSection
        title="홈 화면에 설치"
        description="브라우저 주소창 없이 보관함을 바로 열 수 있습니다."
      >
        {installed ? (
          <p role="status" className="text-sm">
            앱으로 실행하고 있습니다.
          </p>
        ) : (
          <>
            {prompt && (
              <Button
                className="min-h-11 w-full sm:w-auto"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setMessage("");
                  try {
                    const choice = await prompt.prompt();
                    setMessage(
                      choice.outcome === "accepted"
                        ? "설치를 요청했습니다. 완료되면 홈 화면에서 Karakeep을 열어 주세요."
                        : "설치를 취소했습니다. 원할 때 브라우저 메뉴에서 다시 설치할 수 있습니다.",
                    );
                  } catch {
                    setMessage(
                      "브라우저 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택해 주세요.",
                    );
                  } finally {
                    clearPrompt();
                    setBusy(false);
                  }
                }}
              >
                홈 화면에 설치
              </Button>
            )}
            <div className="space-y-3 text-sm leading-relaxed">
              <p>
                <strong>Android</strong>
                <br />
                Chrome으로 보관함을 열고 메뉴(⋮) → 앱 설치 또는 홈 화면에 추가를
                선택하세요. 설치 후 홈 화면의 Karakeep 아이콘으로 열어 주세요.
              </p>
              <p>
                <strong>iPhone·iPad</strong>
                <br />
                Safari에서 공유 → 홈 화면에 추가를 선택하세요. 이 환경에서는
                웹앱을 다른 앱의 공유 대상으로 등록할 수 없으므로 링크를 복사해
                보관함에 붙여 넣으세요.
              </p>
            </div>
          </>
        )}
        {message && (
          <p role="status" className="text-sm leading-relaxed">
            {message}
          </p>
        )}
      </SettingsSection>
      <SettingsSection title="다른 앱에서 링크 보내기">
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          <li>Android에서는 먼저 위 방법으로 Karakeep을 설치하세요.</li>
          <li>
            웹페이지나 X 게시물에서 공유를 누르고 Karakeep을 선택하세요. 목록에
            없으면 더 보기를 확인하세요.
          </li>
          <li>
            공유 화면에서 주소를 확인하고 내 메모를 적은 뒤 한국어로 보관을
            누르세요. 로그인이 필요하면 로그인 후 같은 주소로 이어집니다.
          </li>
        </ol>
        <p className="text-sm leading-relaxed text-muted-foreground">
          공유 목록에 앱이 보이지 않는 브라우저에서는 링크 복사를 이용하세요.
          보관을 누른 뒤에만 저장하며, 번역은 서버에서 계속 처리합니다.
        </p>
        <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
          <Link href="/dashboard/discover">링크 붙여 넣고 보관하기</Link>
        </Button>
      </SettingsSection>
      <SettingsSection title="밖에서 연결이 안 될 때">
        <p className="text-sm leading-relaxed">
          휴대폰에서 Tailscale이 연결돼 있는지 확인하세요. 지금은 이 노트북에서
          실행하므로 노트북도 켜져 있고 네트워크에 연결돼 있어야 합니다. 연결이
          끊긴 동안에는 저장 완료를 표시하지 않습니다.
        </p>
      </SettingsSection>
    </>
  );
}
