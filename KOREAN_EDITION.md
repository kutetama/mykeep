# 한국어 자료 보관용 Karakeep

Karakeep v0.34.1을 기반으로 만든 개인용 초기 버전이다. 링크를 접수하면 읽기용 본문을 추출하고, 한국어로 번역한 결과를 저장한다. 요약·태그·검색은 저장된 한국어 본문을 사용한다. 상위 프로젝트의 AGPL-3.0 라이선스를 유지한다.

현재 개인 브랜드는 **mykeep**이며 Android APK는 **0.4.4**, 서버 번역은 **버전 5**다. 설치 방법과 최신 모바일 변경은 [Android 앱 안내](docs/ANDROID_APP.md), 조사 근거·배포 검증·남은 제한은 [2026-10-23 개선 기록](docs/IMPROVEMENT_RESEARCH_2026_10_23.md)을 따른다. 이 문서의 웹 사용 설명과 Android 앱의 오프라인 동작은 구분한다.

## 이 노트북에서 사용

현재 실행 주소는 Git에서 제외한 `.env.local`의 `NEXTAUTH_URL`에 있다. Tailscale 개인 HTTPS 주소를 연결했으므로 노트북과 휴대폰에서 같은 Tailscale 계정으로 연결한 뒤 이 주소를 사용한다. 번역 API 서버 주소와 앱 접속 주소는 서로 다르다. `http://localhost:3000`은 로컬 상태 점검용이며 로그인과 사용에는 설정된 HTTPS 주소를 사용한다.

1. `Start-Karakeep.cmd`를 실행하면 서버·검색·백그라운드 작업이 시작된다. 창을 닫아도 서비스는 실행된다.
2. 브라우저에서 가입한다. 첫 번째 사용자가 관리자가 된다.
3. **자료 찾기**에서 웹·X 검색을 열고 찾은 링크를 붙여 넣는다. 내 메모를 함께 적어 **한국어로 보관**을 누른다. 번역 상태가 완료되면 한국어 본문을 읽고 메모·하이라이트·태그를 남긴다. 기존 새 항목 입력도 사용할 수 있다.
4. 번역본의 **Markdown** 버튼으로 본문·출처·요약·태그·하이라이트·메모를 한 파일로 내려받아 옵시디언에서 연다.
5. 종료할 때는 `Stop-Karakeep.cmd`를 실행한다. 저장한 데이터는 유지된다.

`Status-Karakeep.cmd` 또는 `node scripts/local-service.mjs status`로 실행 상태를 확인한다. `ready: true`는 관리 중인 프로세스가 살아 있고 로컬 웹·검색 응답이 정상이라는 뜻이다. 외부 VPN이나 휴대폰에서 접속된다는 검사는 아니다.

배포용 실행은 웹·워커·관리 중인 검색 프로세스가 예기치 않게 종료되면 남은 프로세스를 정리하고 함께 다시 시작한다. 반복 실패 시 1초부터 최대 60초까지 재시도 간격을 늘린다. 진행 상태와 프로세스 ID는 `.local/runtime.json`에 기록한다. 명시적인 종료는 재시작하지 않는다. 개발 실행과 `node scripts/run-local.mjs --production --no-restart`는 자동 복구하지 않는다.

이 노트북에는 현재 사용자 권한의 Windows 예약 작업을 등록했다. 사용자 로그인 때와 1분 간격으로 실행 상태를 확인하고, 관리 프로세스가 종료됐으면 앱을 다시 시작한다. 이전 관리 프로세스가 남긴 하위 프로세스는 작업공간 경로·실행 파일·부모 PID·생성 시각이 일치할 때만 정리한다. 제어 명령을 동시에 실행해도 중복으로 시작하지 않도록 운영체제가 해제하는 잠금을 사용한다.

`Stop-Karakeep.cmd`는 종료 상태를 기록하므로 예약 작업이 다시 켜지 않는다. 다시 사용할 때 `Start-Karakeep.cmd`를 실행한다. `node scripts/local-autostart.mjs status`로 예약 작업을 확인하고, `remove`로 이 작업공간의 자동 시작만 제거하거나 `install`로 등록한다. 제거해도 현재 앱과 저장 자료는 유지된다. 예약 작업 실행 기록은 `.local/autostart.log`에 있다.

이 방식은 **현재 사용자가 로그인한 상태에서 노트북이 켜져 있고 깨어 있어야** 동작한다. 재부팅 후 로그인 전이나 전원 꺼짐·절전 중 접속을 보장하지 않는다. 재부팅·로그아웃 없이 실제 예약 작업을 수동 실행하고 시간 주기 실행을 확인했다. Tailscale 개인 HTTPS 접속과 다른 Tailscale 기기의 응답을 확인했으며 실제 휴대폰 이동통신 조작은 수행하지 않았다. 전원·절전·방화벽·공유기 설정과 PowerShell 실행 정책은 변경하지 않았다.

주소가 바뀌면 `.env.local`의 `NEXTAUTH_URL`을 수정하고 서비스를 다시 시작한다. 포트는 URL에서 읽는다. 3000 포트를 다른 앱이 사용 중이라면 먼저 충돌을 해결한다. 서비스 기록은 `.local/service.log`, `.local/service-error.log`에 있다.

## API 설정

API 주소·모델·인증값은 `.env.local` 한 곳에서 관리한다. 이 파일은 Git에 포함하지 않는다. 초기 설정 파일은 다음처럼 생성한다. 기존 파일이 있으면 덮어쓰지 않는다.

```sh
node scripts/setup-local.mjs --origin http://YOUR_PC_IP:3000 --base-url http://YOUR_MODEL_HOST:8000/v1 --model YOUR_MODEL_NAME
node scripts/build-local.mjs
node scripts/local-service.mjs start
```

주요 설정:

| 설정 | 의미 |
| --- | --- |
| `OPENAI_BASE_URL` | OpenAI 호환 모델 서버의 `/v1` 주소 |
| `OPENAI_API_KEY` | 해당 서버의 인증 토큰. 인증 없는 로컬 서버는 SDK용 임의 문자열 사용 |
| `INFERENCE_TEXT_MODEL` | 요약·태그 모델 |
| `TRANSLATION_MODEL` | 본문 번역 모델. 미지정 시 위 모델 사용 |
| `INFERENCE_OUTPUT_SCHEMA=json` | 현재 로컬 모델에서 확인한 JSON 응답 형식 |
| `INFERENCE_DISABLE_THINKING=true` | 호환 서버에 `enable_thinking: false` 전달 |
| `TRANSLATION_CHUNK_CHARS` | 번역 요청별 최대 원문 문자 수. 로컬 설정은 2500 |
| `TRANSLATION_MAX_CHARS` | 문서 전체 한도. 기본 500000자 |
| `TRANSLATION_MAX_CHUNKS` | 문서당 번역 요청 수 한도. 기본 200회 |
| `TRANSLATION_TIMEOUT_SEC` | 번역 요청 제한 시간. 기본 120초 |
| `CRAWLER_JOB_TIMEOUT_SEC` | 수집·번역 작업 전체 제한 시간. 로컬 설정은 1800초 |

현재 모델은 `Qwen3.8-27B`다. 사용자 지정 엔드포인트의 모델 목록에서 `max_model_len: 128000`과 실제 번역 응답을 확인했다. 앱은 긴 문서를 구간별로 번역한다. KV 캐시는 모델 서버의 실행 설정이며 앱 요청에서 설정하지 않는다.

## 자료 찾기와 모바일 공유

**자료 찾기**는 웹·X 검색 선택, 링크·공유 문장 붙여 넣기, 개인 메모, 한국어 저장을 제공한다. 현재 노트북은 API 키 없이 DuckDuckGo HTML 검색을 앱 안에서 사용한다. X 탭은 검색엔진에 색인된 공개 게시물만 찾으며 실시간 전체 검색이 아니다. 검색엔진이 차단하거나 응답 형식을 바꾸면 오류와 외부 검색 링크를 표시한다. 유료 검색 API는 연결하지 않았다. 검색 결과의 제목·미리보기 문장은 화면에서만 사용하고 저장 요청에는 URL과 직접 작성한 메모만 보낸다.

공개 X 게시물은 X의 공식 공개 임베드 응답에서 게시글 본문을 추출한다. 작성자·날짜 바닥글과 일반 로그인 화면은 본문에 섞지 않는다. 웹 페이지가 차단됐으면 같은 사이트의 RSS·Atom에서 URL이 정확히 일치하는 전문을 찾는다. 요약만 있는 항목이나 다른 글로 대체하지 않는다. 이 경로에서도 본문을 확보하지 못하면 수집 실패로 표시하며 차단 안내 화면을 번역 완료로 저장하지 않는다. 비공개 게시물·전체 스레드 수집을 지원한다는 뜻은 아니다.

X의 `twitter.com`, 모바일 주소와 사진/동영상 접미 주소는 게시물 URL로 정리한다. 알려진 광고 추적 매개변수를 제거하며, 일반 웹페이지의 실제 검색 조건과 해시 경로는 유지한다. 같은 링크를 다시 저장하면 기존 자료를 재사용하고, 자료 찾기에서 입력한 메모는 기존 메모 뒤에 추가한다. 같은 메모를 재전송해도 한 번만 추가한다.

설치형 웹 앱의 `share_target`은 `/capture`로 공유 내용을 받는다. 원문 제목은 무시하고 공유 문장에서 URL만 추출한다. 로그인 전이면 URL만 15분짜리 HttpOnly 쿠키에 보관하고 로그인 후 입력 화면으로 복원한다. **사용자가 저장 버튼을 누르기 전에는 자료를 만들지 않는다.** 링크 수신 후에는 303 응답으로 같은 접속 주소의 화면을 연다.

OS 공유 메뉴의 웹 앱 지원은 브라우저마다 다르며, 설치된 PWA에서 사용하는 기능이다. [MDN 지원 표](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target)를 참고한다. 운영 주소는 Tailscale HTTPS이지만 모든 휴대폰의 설치·공유 메뉴가 동작한다고 검증한 것은 아니다. 링크 붙여 넣기와 서버 공유 수신·로그인 복원은 가상 환경에서 검증했다. Android APK 설치·공유 안내는 별도 문서를 따른다.

검색 API를 나중에 한꺼번에 연결할 때 사용하는 서버 설정:

| 설정 | 의미 |
| --- | --- |
| `DISCOVERY_SEARCH_URL` | 검색 연결 서버의 HTTP(S) 주소. 비어 있으면 외부 검색만 제공 |
| `DISCOVERY_SEARCH_TOKEN` | 연결 서버에 보낼 선택적 Bearer 토큰. 클라이언트에 노출하지 않음 |

연결 서버 계약은 `POST {"query":"관심 주제","channel":"web 또는 x","limit":10}` → `{"results":[{"url":"https://...","title":"제목","description":"설명"}]}`이다. 15초 제한, 응답 256KiB 한도, URL 검증·중복 제거·개수 제한을 적용한다. X 검색에는 게시물 주소만 노출한다. 공급자별 인증·변환은 해당 연결 서버에 구현한다. 키가 없는데 가짜 결과를 보여 주거나 모델에 검색을 대신 시키지 않는다.

## 목록별 지식 정리

직접 만든 일반 목록의 **지식 정리 노트**에서 질문·핵심 내용·내 결론·남은 질문을 작성한다. 같은 목록의 내 자료 중 출처를 최대 50개 선택하고 요약·메모·하이라이트를 참고한다. 노트는 목록 소유자에게만 보이며 공개 목록이나 협업자의 읽기 권한으로 노출되지 않는다.

입력을 멈추면 자동 저장하며 저장 버튼도 제공한다. 다른 화면의 저장 버전과 충돌하면 덮어쓰지 않고 두 내용을 확인하게 한다. 저장하지 못한 초안은 현재 탭의 임시 저장소에 남기며 같은 탭에서 다시 열면 복원한다. 탭을 닫거나 브라우저가 저장소를 지우면 임시 초안을 잃을 수 있으므로 **저장됨** 상태를 확인한다. 출처를 삭제하거나 목록에서 제거해도 노트의 작성 내용은 유지된다.

기존 검색 화면의 일반 단어 검색에서 질문·핵심 내용·결론·남은 질문과 목록 이름을 찾을 수 있다. **지식 노트** 영역에서 결과를 연다. 북마크 전용 필터와 의미 검색은 지식 노트에 적용하지 않는다.

**Markdown**은 저장된 작성 내용과 선택한 출처 URL·요약·메모·하이라이트를 담는다. 번역이 준비되지 않은 링크의 원문 제목·요약·하이라이트는 제외하며, 삭제되거나 접근할 수 없는 출처는 누락 개수를 표시한다. 개별 자료의 본문 전체는 기존 상세 화면의 Markdown을 사용한다.

기존 백업 ZIP에도 `knowledge-notes.json`과 `knowledge/`의 Markdown을 추가했다. Markdown은 옵시디언에서 바로 읽을 수 있다. 기존 북마크 JSON 가져오기는 지식 노트를 자동 복원하지 않으므로 전체 앱 복구에는 `.local/data`의 SQLite 백업을 사용한다.

## 외부 접속 준비

기존 VPN과 도메인이 없어 Tailscale 개인 네트워크의 HTTPS Serve 방식을 연결했다. [공식 안내](https://tailscale.com/docs/features/tailscale-serve)에 따라 기기의 `*.ts.net` 주소로 같은 개인 네트워크의 휴대폰에서 접근한다. 노트북의 설치·로그인과 `serve --bg --https=443 http://127.0.0.1:3000` 구성을 확인했다. 휴대폰도 같은 계정의 Tailscale 연결을 켜 둔다. HTTPS 인증서 검사를 끄지 않고 다른 기기의 HTTP 200과 로그인·메모 저장·검색·Markdown을 점검했다. 공개 Funnel·서브넷 경로·출구 노드는 구성하지 않았다.

`node scripts/remote-access.mjs`는 설치·로그인 상태를 읽어 `.local/remote-access-plan.json`에 기록하는 준비 도구다. 실제 Serve 연결 검사는 `tailscale serve status --json`과 HTTPS 응답으로 별도 확인한다. `scripts/set-public-origin.mjs`로 앱 주소를 HTTPS로 바꾸고 재시작했다. 기존 설정은 `.local/backups`에 보관했으며 번역 API·모델 설정을 유지했다. 이전 HTTP 주소의 로그인 쿠키는 새 HTTPS 주소로 옮겨지지 않으므로 새 주소에서 로그인한다.

VPN은 접속 경로를 제공한다. 앱을 실행하는 노트북이 꺼지면 앱도 멈춘다. 노트북을 꺼도 계속 쓰려면 상시 켜 둔 기기로 운영 위치를 옮겨야 한다. 사용자 요청에 따라 접속 점검은 가상으로 수행했으며 휴대폰 이동통신을 직접 조작하지 않았다.

## 저장 정책

- 원문 HTML·외국어 제목·설명은 처리 과정에서만 사용한다. 모든 번역 구간의 형식·누락 검사를 통과한 뒤 한국어 본문을 저장한다.
- 이미 한국어인 본문은 번역 API 없이 저장한다. 코드·URL·제품 식별자는 보존한다. 원문 HTML 주석과 숨은 속성 텍스트는 제거한다.
- 원본 페이지 보관·스크린샷·PDF·동영상·배너 이미지 다운로드를 차단한다. SingleFile HTML 업로드로 우회할 수 없다.
- API 미설정 시 URL과 대기 상태를 남긴다. 실패하거나 한도를 넘으면 원문을 대신 저장하지 않고 재시도 상태를 남긴다.
- 같은 출처 본문 해시와 번역 버전·모델의 완료 결과는 재사용한다. 다시 수집해도 개인 메모는 보존한다.
- 자동 요약에도 한국어 검사를 적용한다. 긴 영어 문장이 섞인 결과는 저장 전에 번역하며, 결과 검사가 실패하면 요약 작업을 실패로 처리한다.
- 숫자는 실제 값을 비교한다. `65 million`과 `6,500만`은 같은 값으로 인정하지만 값이 달라지거나 빠지면 실패 처리한다. 독립 URL·계정명·`ops:Application` 같은 식별자는 그대로 보존한다. 영문 제목이나 누락이 남은 구간은 해당 구간만 최대 두 번 보정하고 전체 검사를 통과한 뒤 저장한다. 보정 요청도 문서의 모델 요청 수 한도에 포함된다.
- 기존 설치에 있던 원문 자료·백업은 자동 삭제하지 않는다. 신규 링크 저장 경로에 적용되는 정책이다.

상태는 `pending → translating → translated/skipped`이며 실패는 `failed`, API 미설정은 `waiting`이다. 상세 화면에서 소유자만 재시도를 요청할 수 있다. 모델 응답의 오류 내용이나 원문을 오류 메시지에 첨부하지 않는다. 구조·숫자·외국어 문장 검사는 의미의 완전한 일치를 보장하는 번역 감수가 아니므로 중요한 자료는 출처와 대조할 수 있어야 한다.

## 개발·검증

Node.js 24와 pnpm 11을 사용했다. 의존성 설치 후 `node scripts/build-local.mjs`로 웹을 빌드한다. 개발 모드는 `node scripts/run-local.mjs`다. Windows에서 시작·종료 도구는 저장된 PID와 실제 실행 파일 경로가 일치하는지 확인한 다음 해당 프로세스 트리만 제어한다.

검증 명령은 각 패키지 디렉터리에서 실행한다. pnpm의 자동 의존성 재검사를 피하려면 `--config.verify-deps-before-run=false`를 추가한다.

```sh
# packages/shared
pnpm --config.verify-deps-before-run=false exec vitest run translation.test.ts
pnpm --config.verify-deps-before-run=false exec vitest run discovery.test.ts
# apps/workers
pnpm --config.verify-deps-before-run=false exec vitest run workers/translation/crawler.integration.test.ts
pnpm --config.verify-deps-before-run=false exec vitest run workers/utils/publicSources.test.ts
# packages/trpc
pnpm --config.verify-deps-before-run=false exec vitest run routers/bookmarks.test.ts
pnpm --config.verify-deps-before-run=false exec vitest run routers/discovery.test.ts
pnpm --config.verify-deps-before-run=false exec vitest run routers/knowledge.test.ts
# 저장소 루트
node --test scripts/remote-access.test.mjs
node --test scripts/local-runtime.test.mjs
node --test scripts/service-control-lock.test.mjs
node --test scripts/service-ownership.test.mjs
```

번역 단위 검사, 실제 SQLite 저장 경계 검사, 북마크·내보내기 접근 권한·메모 보존 검사를 제공한다. 웹·모바일·워커·tRPC 타입 검사와 웹·워커 빌드를 확인했다. `scripts/verify-e2e.mjs`는 실행 중인 서버에 별도 검증 계정을 생성해 실제 번역·중복 저장·한국어 검색·자동 요약·Markdown 다운로드를 검사한다. 기본 대상은 로컬 서버이며 다른 주소는 `VERIFY_ORIGIN`으로 지정한다. 검증 계정과 자료가 생성되므로 개인 운영 계정과 구분해 사용한다. 결과는 Git에서 제외한 `.local/verification.json`에 기록한다.

가상 모바일 점검 결과와 수정 사항은 [2026-10-22 점검 기록](docs/QA_2026-10-22.md)에 정리했다.

`node scripts/verify-capture.mjs`는 별도 검증 계정을 만들고 공유 수신·로그인 후 복원·본문 비보관·잘못된 입력 차단·자동 저장 방지를 실제 HTTP 요청으로 검사한다. 결과는 `.local/capture-verification.json`에 저장한다. OS의 공유 메뉴를 직접 조작하는 검사는 아니다.

`node scripts/verify-knowledge.mjs`는 검증 계정과 목록·자료를 만들고 노트 저장·버전 충돌·출처 제거·접근 권한·Markdown을 실제 서버에서 검사한다. 결과는 `.local/knowledge-verification.json`에 저장한다. 지식 노트와 접속 준비의 추가 점검은 [2026-10-23 점검 기록](docs/QA_2026-10-23.md)을 따른다.

`node scripts/verify-local-recovery.mjs`는 **기존 계정이 없는 기본 로컬 시험 환경**에서만 실행한다. 이 작업공간의 관리 프로세스·실행 파일·부모 PID를 확인한 다음 웹·워커·검색을 각각 종료해 복구를 검사한다. 매번 새 개인 메모를 저장하고 검색되는지 확인하며, 명시적 종료·재시작과 임시 계정 정리도 수행한다. 결과는 `.local/recovery-verification.json`에 있다. 외부 서버와 Windows의 네트워크·절전 설정을 변경하지 않는다.

예약 작업이 등록된 같은 시험 환경에서는 `node scripts/verify-local-recovery.mjs --autostart`로 관리 프로세스 자체 종료 후 실제 예약 작업이 남은 하위 프로세스를 정리하고 앱을 복구하는지 검사한다. 명시적 종료를 예약 작업이 존중하는지도 확인한다. 실제 재부팅·로그아웃이나 휴대폰 조작은 수행하지 않는다.

`node scripts/verify-remote-access.mjs`는 설정된 개인 HTTPS 주소에서 별도 점검 계정으로 회원가입·로그아웃·로그인, Secure·HttpOnly 쿠키, 공유 URL 복원, 메모 저장·검색·Markdown을 검사한다. 점검 자료와 해당 계정만 API로 정리하며 결과는 `.local/remote-access-verification.json`에 기록한다. 비밀번호와 세션 쿠키는 파일에 기록하지 않는다.

`Backup-Karakeep.cmd` 또는 `node scripts/local-backup.mjs create`로 전체 데이터·번역 에셋·작업 큐·검색 인덱스를 백업한다. 백업 중 잠시 서비스를 멈추고 끝나면 원래 실행 상태로 돌린다. 하루 한 번 백업하는 현재 사용자 예약 작업을 구성했으며, 기존 백업은 자동 삭제하지 않는다. 설정과 인증 키를 포함한 `.env.local`은 데이터 스냅샷에서 제외한다. 자세한 복원 방법은 [로컬 백업 안내](docs/LOCAL_BACKUP.md)를 참고한다. `.local`의 데이터·실행 파일·검증 계정·로그를 Git에 넣지 않는다.

## 남은 범위

현재 목표는 모바일 브라우저에서 URL 저장 → 한국어 읽기 → 메모 → 검색 → 옵시디언 내보내기다. 반응형 화면 검수와 모바일 소스 타입 검사를 수행했으며 실제 휴대폰의 공유 메뉴·설치형 앱 검증은 별도로 필요하다.

키가 필요한 정식 검색 API, X 스레드 전체 수집, 기존 자료의 일괄 전환은 후속 범위다. 상시 운영 기기 변경은 사용자의 최신 요청에 따라 나중에 진행한다. 외부 접속 경로는 연결했으며 24시간 운영은 노트북의 전원·네트워크·절전 상태에 달려 있다. 로그인·봇 차단·동적 렌더링 때문에 확보하지 못한 본문은 번역할 수 없다. PDF·이미지 링크는 현재 번역 미지원 상태를 표시한다. 원문을 다시 수집해 본문이 바뀌면 기존 하이라이트 위치를 확인해야 한다.

## 모바일 설치·공유 안내

앱의 **설정 → 모바일 설치·공유**에서 홈 화면 설치와 다른 앱에서 링크 보내는 방법을 확인한다. 설치 프롬프트를 지원하는 브라우저에서는 설치 버튼을 표시한다. Android 공유 대상은 웹 앱 설치 후 사용하며, iOS는 링크 복사·붙여넣기를 안내한다. 네트워크 전용 서비스 워커는 문서·API·공유 본문을 오프라인 캐시에 저장하지 않고 연결 실패 안내만 제공한다.

## 개인 GitHub 코드 보관

개인 비공개 저장소는 `kutetama/mykeep`이다. 원본은 upstream으로 보존하고 개인화한 소스는 personal 브랜치로 보관한다. 사용자 데이터·설정·인증 키·로그는 업로드하지 않는다. 로컬의 정확한 커밋 이력은 별도 Git bundle로도 보관한다. 이 PC의 Git CLI 로그인은 아직 없어 GitHub 연결 도구로 코드 스냅샷을 동기화하며, 원격 커밋 식별자는 로컬 커밋과 다를 수 있다.
