# ChatGPT 승인 화면 대기 점검 — 미배포 소스

## 현재 확인한 범위

- 사용자 보고: `auth.openai.com`의 mykeep 연결 승인 화면에서 버튼이 회전하며 멈춤. 일반 Chrome에서도 동일하며, 최근 앱에서 mykeep을 다시 열어도 미연결이고 `Continue with ChatGPT`가 표시됨.
- 이 정보만으로 OpenAI 승인 처리 실패, 기기의 로컬 응답 전달 실패, 앱 복귀 처리 실패 중 하나를 원인으로 확정할 수 없다. 사용자 계정의 실제 승인 성공은 미확인이다.
- 이전 0.5.30 가상 검증은 로컬 응답과 복귀 페이지를 확인한 것이다. 실제 OpenAI 승인 화면이 통과했다고 해석하지 않는다.

## 소스 변경

- 설정의 기본 `Continue with ChatGPT`는 선택한 저장 계정의 발급된 client ID를 사용한다. 새 등록은 첫 연결 또는 명시적인 ‘다른 ChatGPT 계정 추가’에서만 시작한다. 계정 읽기가 끝나기 전에는 로그인을 시작하지 않는다.
- Android는 시스템 브라우저를 열고 로컬 응답 수신 여부를 직접 감시한다. 브라우저의 복귀 신호가 없더라도 수신한 응답을 처리하며, 앱 복귀 직후 도착하는 응답에는 1.2초의 여유를 둔다. Expo의 전역 auth-session 대기 상태에 의존하지 않는다.
- 승인 대기, 승인 결과 수신 후 연결 처리, 계정 확인을 구분해서 표시한다. 대기 중 취소할 수 있으며 응답 대기는 10분으로 제한한다.
- 앱으로 돌아오는 과정에서 설정 화면이 다시 생성되어도 현재 진행 단계와 마지막 안전한 오류 안내를 같은 Google 계정의 메모리 내 클라이언트에서 읽는다. 앱 프로세스가 종료된 로그인 거래를 복구하는 기능은 아니다.
- 브라우저 열기 실패(CG-A1), 승인 결과 미수신(CG-A2), 수신기 종료(CG-A3), 시간 초과(CG-A4), 사용자 취소(CG-A5)를 구분한다. 미수신은 OpenAI 서버 장애를 뜻하지 않는다.
- 로컬 수신 상태 조회는 `waiting/received/closed/idle`만 반환한다. OAuth 코드·토큰·인증 주소는 진단이나 앱 복귀 링크에 넣지 않는다. 기존 state, PKCE, nonce, 등록 ID와 검증된 계정의 일치 검사도 유지한다.
- 로그인만으로 번역 AI를 변경하지 않는다. 연결 취소나 실패는 기존 계정의 저장된 인증정보를 지우지 않는다.

## 검증

- 모바일 전체 Vitest: 74개 파일, 829개 테스트 통과. 실제 Android 어댑터에서 브라우저 복귀 신호 없음, 지연 응답, 수동 앱 복귀, 응답 없는 딥링크, 계정 변경, 동시 로그인 차단, 시간 초과, 취소 후 재연결, 늦은 브라우저 오류를 가상으로 검증했다.
- TypeScript `tsc --noEmit` 통과. 변경 TypeScript/TSX 파일의 oxlint 통과.
- `node scripts/verify-chatgpt-native.mjs`로 실제 Java 로컬 수신기와 RSA 검증 코드를 JVM에서 실행했다. 상태 조회가 응답을 소비하지 않으며 잘못된 요청·취소·만료와 정상 응답을 구분하는 것을 확인했다.
- Android `:mykeep-chatgpt:compileReleaseKotlin --offline` 통과. APK를 생성하지 않고 변경한 Kotlin 브리지도 컴파일했다.
- 저장소 전체 공통 검사에는 별도 실패가 남는다. `pnpm preflight`는 변경하지 않은 기존 파일의 포맷 문제로 중단됐고, `sherif`는 기존 React Testing Library·jsdom 버전 차이와 루트 의존성 배치를 지적했다. OpenAPI check도 기존 명세와 생성 결과의 차이로 실패했다. 관련 패키지·명세·의존성 파일은 이번 변경에 포함되지 않는다. Git의 sh 훅에서는 pnpm을 찾지 못해 해당 검사를 PowerShell에서 별도 실행한 뒤, 모바일 범위의 통과 결과와 전체 검사 실패를 기록하고 소스를 커밋했다.
- 별도의 기존 QA APK에서 응답 전달을 지연시킨 시험도 정상 복귀했다. 관측 시 앱 프로세스는 `isFrozen=false`였으며, Android 앱 동결을 원인으로 재현하지 못했다. 이 시험은 새 소스의 Android 실행 검증을 대신하지 않는다.
- 소유한 `mykeep_qa` 가상 기기의 합성 자료를 지우고 기존 배포본 0.5.30으로 복원했다. 임시 Chrome 플래그·디버그 설정·패킷 지연 규칙·root 상태와 통신 설정을 원복하고 가상 기기를 종료했다. 사용자 휴대폰은 조작하지 않았다.

APK는 빌드하지 않았고 앱 버전 및 다운로드 페이지는 0.5.30 그대로다. 다음 명시적 빌드 요청 후 새 Android 코드의 실행 확인이 필요하며, 실제 계정 승인 성공과 번역 성공은 별도의 확인 항목으로 남긴다.

## 공식 근거

- [Registration and sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in): 신규 등록과 기존 등록 재사용, 동일 거래의 정확한 loopback URI, state·nonce·PKCE 검증.
- [Accounts and sessions](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions): 같은 호스트·계정의 client ID 재사용과 등록별 인증정보 분리.
