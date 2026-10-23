import { MobileInstall } from "@/components/shared/MobileApp";
import { SettingsPage } from "@/components/settings/SettingsPage";

export const metadata = { title: "모바일 설치·공유 | mykeep" };

export default function MobilePage() {
  return (
    <SettingsPage
      title="모바일 설치·공유"
      description="홈 화면에서 열고, 다른 앱에서 발견한 링크를 바로 보내세요."
    >
      <section className="mb-8 space-y-3">
        <h2 className="text-xl font-semibold">mykeep Android 앱</h2>
        <p className="text-sm text-muted-foreground">
          Android에서 APK를 내려받아 설치하세요. Tailscale에 연결한 뒤 기존
          계정으로 로그인하면 같은 서재를 이용할 수 있습니다.
        </p>
        <a
          className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-primary-foreground"
          href="/api/mobile/android"
        >
          Android APK 내려받기
        </a>
      </section>
      <MobileInstall />
    </SettingsPage>
  );
}
