import { MobileInstall } from "@/components/shared/MobileApp";
import { SettingsPage } from "@/components/settings/SettingsPage";

export const metadata = { title: "모바일 설치·공유 | Karakeep" };

export default function MobilePage() {
  return (
    <SettingsPage
      title="모바일 설치·공유"
      description="홈 화면에서 열고, 다른 앱에서 발견한 링크를 바로 보내세요."
    >
      <MobileInstall />
    </SettingsPage>
  );
}
