# mykeep Google Drive 보관

Android 0.2.0부터 번역 전문·직접 작성한 메모·요약·태그를 개인 Google Drive에 보관한다. 서버가 글을 수집·번역하고 Drive에 올리며, Android 앱은 Google Drive API에서 직접 자료를 내려받는다. 동기화한 자료는 노트북이 꺼져 있거나 인터넷이 없어도 앱의 **내 서재**에서 읽고 본문 전체를 검색할 수 있다.

현재 구현은 서버에서 Drive로 보내는 보관과 앱의 읽기 기능이다. 새 자료 수집·번역·편집에는 기존 서버가 필요하다. Drive 직접 편집을 서버에 되돌리는 양방향 동기화와 iCloud는 지원하지 않는다. 목록별 지식 노트·밑줄·첨부 파일은 기존 서버와 노트북 전체 백업에 보관하며 이번 Drive 글 보관 대상에는 포함하지 않는다.

## 처음 연결

1. 개인 Google Cloud 프로젝트에서 Google Drive API를 사용 설정한다.
2. Google Auth Platform에 앱 이름 `mykeep`과 `https://www.googleapis.com/auth/drive.file` 권한을 등록한다. 이 권한은 앱이 만들거나 사용자가 허용한 파일에 한정된다.
3. **같은 프로젝트**에 웹 애플리케이션과 Android OAuth 클라이언트를 만든다. Android 패키지는 `app.kutetama.mykeep`, 서명 SHA-1은 웹 `/settings/cloud`에서 확인한다. 서버는 Android 일회용 코드를 교환하므로 웹 리디렉션 URI는 등록하지 않는다.
4. 웹 클라이언트 JSON을 내려받고 `node scripts/configure-google-drive.mjs <파일 경로>`를 실행한다. 도구는 Client ID와 Secret만 무시된 `.env.local`에 넣는다. 채팅·Git·APK에 비밀 키를 넣지 않는다. `node scripts/local-service.mjs stop` 뒤 `start`로 서비스를 다시 시작한다.
5. 최신 APK에서 로그인 후 **보관·동기화 → Google Drive 연결**을 누르고 계정·권한을 승인한다. 첫 업로드 후 **지금 동기화**로 기기 사본을 확인한다.

Google Cloud에서 결제 계정 연결을 요구하면 계정과 연결 내용을 확인한다. 이 기능은 Drive API만 사용하며 유료 서버를 만들지 않는다. 외부 사용자용 OAuth 앱이 테스트 상태이면 장기 토큰이 7일 뒤 만료될 수 있으므로 장기 사용 전 Google 게시 안내를 확인한다.

## 저장과 복구

- 개인 Drive에 비공개 `mykeep` 폴더와 글별 전체 Markdown·JSON, `library.json` 목록을 보관한다. 한국어 번역이 완료되었거나 한국어로 판정된 링크, 직접 만든 텍스트만 전송한다. 원문 페이지와 이미지 사본을 자동 업로드하지 않는다.
- 글 변경은 새 해시 이름의 파일로 보관한다. 모든 글 업로드 성공 후 목록을 갱신한다. 앱도 본문 해시·소유 서재를 검증하고 전체 가져오기가 끝나야 기기 목록을 바꾼다. 중간 실패 때 이전의 완전한 사본을 유지한다.
- 서버 삭제 글은 현재 목록에서 빠지지만 과거 Drive 파일은 자동 삭제하지 않는다. 수집·번역 실패 중에는 기존 완전한 클라우드 사본을 유지한다.
- 서버 업로드는 계정별 약 1분 주기이며 앱은 실행 중·다시 활성화할 때 직접 동기화한다. OS가 앱을 종료한 상태의 백그라운드 동기화는 제공하지 않는다.
- 로그아웃 때 기기 사본과 연결 식별자를 지운다. 연결 해제는 서버 장기 토큰과 기기 사본을 지우며 Drive 파일은 남긴다. Google 계정 권한 관리에서 접근을 철회할 수도 있다.
- 서버 장기 토큰은 계정별 AES-256-GCM으로 암호화해 `DATA_DIR/google-drive`에 보관한다. 복구에는 기존 `NEXTAUTH_SECRET`도 필요하다. API·APK에 Client Secret과 장기 토큰을 보내지 않는다. 앱 단기 토큰은 Google Play 로그인 관리 기능에서 받는다.
- 기기 서재는 최대 글 50,000개, 본문·메모·요약 합계 5천만 문자까지 확인한다. 초과하면 기존 사본을 유지하고 오류를 알린다. 서버 전체 백업은 계속 유지한다.

실제 Google 연결 여부는 `/settings/cloud`에서 확인한다. 가상 테스트 통과만으로 실제 계정 연결과 휴대폰 동의를 완료했다고 판단하지 않는다.

공식 근거: [Drive 권한](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [Drive API 한도·비용](https://developers.google.com/workspace/drive/api/guides/limits), [Android 서버 연결 코드](https://developer.android.com/identity/legacy/gsi/offline-access).

## Android 0.3.0

별도 클라우드 목록·검색 화면을 홈의 내 서재·검색으로 통합했다. 기존 클라우드 진입점은 보관·동기화 관리 화면이다. 서버의 업로드 건수와 기기의 다운로드 건수는 별도로 표시하며, Drive 갱신 시간과 기기 확인 시간도 구분한다. 이미 받은 글은 홈에서 서버 접속 없이 열 수 있다. 검색 필터가 포함된 고급 질의는 서버용이고, 일반 단어 검색은 받은 전문·메모·태그에도 적용한다.
