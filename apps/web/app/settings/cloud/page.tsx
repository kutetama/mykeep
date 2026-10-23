import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import Link from "next/link";
import serverConfig from "@karakeep/shared/config";
import { SettingsPage } from "@/components/settings/SettingsPage";
import CloudSettings from "@/components/settings/CloudSettings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Google Drive 연결 | mykeep" };
export default async function CloudPage() {
  let fingerprint = "APK 빌드 후 표시됩니다.";
  try {
    const release = JSON.parse(
      await readFile(
        resolve(serverConfig.dataDir, "../releases/mykeep-android.json"),
        "utf8",
      ),
    );
    fingerprint =
      release.certificate.match(
        /certificate SHA-1 digest:\s*([a-f0-9]+)/i,
      )?.[1] ?? fingerprint;
  } catch {
    /* Setup remains readable before the first APK build. */
  }
  return (
    <SettingsPage
      title="Google Drive 연결"
      description="번역 전문과 메모를 내 Drive에 보관하고 Android 앱으로 동기화합니다."
    >
      <div className="max-w-3xl space-y-7">
        <CloudSettings />
        <details className="space-y-3 rounded-xl border p-5 text-sm leading-relaxed">
          <summary className="cursor-pointer text-base font-semibold">
            고급 설정 · 처음 연결할 때 필요한 등록 안내
          </summary>
          <ol className="list-decimal space-y-3 pl-5">
            <li>
              <a
                className="underline"
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
              >
                Google Cloud Console
              </a>
              에서 개인 프로젝트를 만들고 Google Drive API를 사용 설정합니다.
            </li>
            <li>
              Google Auth Platform에서 앱 이름을 mykeep으로 등록합니다. 필요한
              데이터 권한은 앱이 만들거나 사용자가 허용한 파일에만 접근하는{" "}
              <code>drive.file</code>입니다.
            </li>
            <li>
              OAuth 클라이언트 두 개를 같은 프로젝트에 만듭니다. 웹 애플리케이션
              클라이언트는 서버용이며, Android 클라이언트에는 아래 패키지와
              인증서 SHA-1을 등록합니다.
            </li>
            <li>
              웹 클라이언트의 JSON 파일을 내려받아 노트북에 저장합니다. 파일
              경로를 사용해{" "}
              <code>
                node scripts/configure-google-drive.mjs &lt;JSON 파일 경로&gt;
              </code>
              를 실행한 뒤 mykeep 서비스를 다시 시작합니다. 비밀 키를 채팅이나
              Git에 올리지 않습니다.
            </li>
            <li>
              <Link className="underline" href="/settings/mobile">
                최신 Android APK
              </Link>
              를 설치하고 홈 화면의 ‘보관·동기화 → Google Drive 연결’을
              누릅니다. 자료는 자동으로 받아 오며 ‘지금 동기화’로 다시 확인할 수
              있습니다.
            </li>
          </ol>
          <div className="space-y-2 rounded-lg bg-muted p-4">
            <p>
              Android 패키지: <code>app.kutetama.mykeep</code>
            </p>
            <p className="break-all">
              인증서 SHA-1: <code>{fingerprint}</code>
            </p>
          </div>
          <p>
            Google OAuth가 외부 사용자용 테스트 상태이면 새로 발급한 장기 연결
            토큰이 7일 뒤 만료될 수 있습니다. 장기 사용 시 Google의 게시·검증
            안내에 맞춰 앱 상태를 설정해야 합니다.
          </p>
        </details>
        <section className="space-y-3 text-sm text-muted-foreground">
          <h2 className="text-lg font-semibold text-foreground">보관 방식</h2>
          <p>
            글별 전체 Markdown과 앱에서 읽는 JSON을 저장합니다. 원문
            페이지·이미지·API 키는 올리지 않습니다. 서버는 수집·번역과 내용
            수정을 담당하고, 앱은 Drive에서 받은 전문을 기기에 보관해 읽고
            검색합니다.
          </p>
          <p>
            Drive 안의 파일을 직접 편집한 내용을 서버에 되돌리는 기능은 아직
            지원하지 않습니다. 변경 이력 파일과 서버에서 삭제한 글의 파일은
            Drive에 남으며, 현재 서재 목록에서는 제외됩니다.
          </p>
        </section>
      </div>
    </SettingsPage>
  );
}
