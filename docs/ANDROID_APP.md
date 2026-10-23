# mykeep Android 앱

## 사용

현재 사용자가 요청한 대상은 **Android APK**다. 앱은 기존 Expo/React Native 앱을 확장했으며 같은 개인 서버의 계정·자료를 사용한다. 웹 주소를 앱 안에 띄우는 방식으로 대체하지 않았다.

1. 휴대폰에서 Tailscale을 연결한다.
2. 서재의 `/settings/mobile`에서 APK를 내려받는다. 설치 파일 경로는 `/api/mobile/android`이며 웹 로그인이 필요하다.
3. 다운로드한 APK를 설치하고 기존 계정으로 로그인한다. 기본 서버 주소는 개인 Tailscale HTTPS 주소다. 필요하면 로그인 화면에서 서버 주소를 바꿀 수 있다.
4. 웹이나 X에서 **공유 → mykeep**을 선택한다. 저장 전 링크를 확인하고 필요한 메모를 직접 작성한다.

개인판의 패키지는 `app.kutetama.mykeep`, 딥 링크는 `mykeep://`, 버전은 `0.2.0`(Android versionCode 3), ABI는 `arm64-v8a`다. 기존 앱과 같은 서명 키로 업데이트한다. 공식 스토어 배포는 이 작업에 포함하지 않는다.

## 기능과 데이터

- Google Drive 보관·앱 직접 동기화·전문 오프라인 검색은 [Drive 연결 안내](GOOGLE_DRIVE.md)를 따른다. 실제 사용 전 전용 Google 앱 등록과 휴대폰의 최초 계정 동의가 필요하다.
- 서재 목록, 한국어 읽기, 메모·밑줄·주제, 기존 오프라인 내려받기 기능.
- 앱 안의 웹·X 검색. 검색 결과의 원문 제목·설명은 기기에 영구 캐시하지 않는다.
- 공유된 본문·제목을 원문 메모로 저장하지 않는다. URL만 추출하고 사용자가 확인한 뒤 저장한다. 링크 없는 텍스트나 파일 공유는 자동 저장하지 않는다.
- 로그인 전에 받은 URL은 OS 보안 저장소에 15분 동안 이어받을 수 있도록 보관한다. API 키는 Android 보안 저장소를 이용한다.
- 주제의 지식 노트는 질문·발견·결론·남은 질문·근거를 연결한다. 직접 만든 소유 목록에서만 쓸 수 있고, 충돌 시 서버 글을 덮어쓰지 않는다. 임시 글은 기기에 보관하며 로그아웃할 때 지운다.
- API 키로 지식 노트를 읽으려면 목록·자료·밑줄 읽기 권한이 필요하고 저장에는 목록 쓰기 권한도 필요하다. 다른 계정의 개인 노트에는 접근할 수 없다.
- 번역은 서버의 기존 Qwen 연결을 사용한다. LLM 주소나 비밀 키를 앱에 복사하지 않는다. 원문 보관 없이 한국어 결과만 저장하는 기존 정책을 따른다.
- X 긴 글은 공개 임베드의 잘림을 감지하면 FxEmbed 공개 API에서 같은 게시물의 전체 텍스트를 다시 수집한다. 이때 공개 게시물 ID를 `api.fxtwitter.com`으로 보내며 계정 정보·메모·X 로그인 쿠키는 보내지 않는다. 이 경로도 전체 본문을 반환하지 않으면 ‘본문 수집 미완료’로 표시하고 기존 저장 본문을 유지한다. 스레드의 다른 게시물이나 인용 글은 자동으로 합치지 않는다.
- 원 프로젝트 소유 Sentry 수집 설정·Expo 프로젝트 연결을 제거했다.

## 재빌드

JDK 21, Android command-line tools와 SDK, Node·pnpm이 필요하다. 이 PC의 빌드 도구는 `.local/android-tools/`에 있고 시스템 환경변수·네트워크·전원 설정은 바꾸지 않았다.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
node scripts/build-android-local.mjs
```

빌드 스크립트는 `JAVA_HOME`, `ANDROID_HOME` 또는 `.local/android-tools/paths.json`을 사용한다. Android 소스를 생성하고 Release APK를 빌드한 뒤 개인 서명 키로 서명·검증한다. 기기에 자동 설치하지 않는다.

- APK: `.local/releases/mykeep-android.apk`
- SHA-256·서명 인증서·패키지 정보: `.local/releases/mykeep-android.json`
- 개인 업데이트 서명 키와 비밀번호: `.local/android-signing/` — Git에 올리지 않는다. 같은 앱을 업데이트하려면 이 폴더를 반드시 보존해야 한다.

SDK 준비 참고: [Android 도구](https://developer.android.com/studio), [Microsoft OpenJDK](https://learn.microsoft.com/en-us/java/openjdk/download), [Expo 로컬 빌드](https://docs.expo.dev/guides/local-app-development/).

Windows의 260자 경로 제한을 피하도록 Gradle 캐시는 사용자 홈의 `.cache/mykeep/g`, 앱 C++ 빌드 캐시는 `.cache/mykeep/android-cxx`를 사용한다. `short-native-paths` Expo 플러그인이 이를 적용한다. Windows 레지스트리나 시스템 설정을 바꾸지 않는다.

물리 휴대폰 조작 없이 코드·번들·빌드와 가상 검증을 수행한다. 현재 모바일 소스는 Android 대상이며 브라우저 미리보기는 일부 기존 네이티브 의존성 때문에 지원하지 않는다. iPhone 설치 파일은 만들지 않았다.
