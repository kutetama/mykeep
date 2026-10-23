# mykeep 개선 조사 · 2026-10-23

작업 시간: 21:06:55–23:06:55 KST. 기존 Android 0.4.1을 기준으로 공식 문서·제품 공개 자료를 읽고 코드와 실행 화면을 대조한다. 아래는 조사 중인 기록이며 배포 완료 목록이 아니다.

## 근거와 적용 판단

| 근거 | 확인한 내용 | mykeep의 관찰과 계획 |
| --- | --- | --- |
| [Android offline-first data layer](https://developer.android.com/topic/architecture/data-layer/offline-first) | 중요한 사용자 입력은 로컬에 먼저 쓰고 네트워크에 나중에 전달하는 방식이 데이터 손실 방지에 적합하다. 재연결 동기화에는 충돌 정책이 필요하다. | 링크·메모 대기열은 이미 존재한다. 서버 읽기 화면의 읽기 위치는 직접 네트워크 쓰기이고 실패 시 마지막 offset이 이미 저장된 것으로 취급된다. 로컬 복원과 재전송을 보완할 후보. |
| [TanStack Query React Native v5](https://tanstack.com/query/latest/docs/framework/react/react-native) | 앱 활성 상태와 화면 초점은 별개이며 화면 비활성 시 구독을 끄고 복귀 때 갱신할 수 있다. | AppState는 연결되어 있지만 홈·그룹·연구 화면 반복 조회는 화면 초점과 연결되지 않았다. 설치된 5.90.2 타입과 코드에서 사용 가능한 API를 확인한 뒤 적용한다. |
| [React Native AppState](https://reactnative.dev/docs/appstate) | Android 알림 패널의 blur는 AppState 변경 없이 발생할 수 있다. 임시 Activity도 background 상태를 만든다. | 읽기 위치는 화면 종료 이벤트에만 기대지 않고 스크롤 중에도 로컬에 보관해야 한다. OS 종료 콜백 수신을 보장한다고 표시하지 않는다. |
| [Drive API 오류 처리](https://developers.google.com/workspace/drive/api/guides/handle-errors) | 403에는 권한 부족뿐 아니라 rateLimitExceeded/userRateLimitExceeded 및 저장 용량 부족 등이 포함된다. 429와 일시적 5xx에는 backoff를 권장한다. | 현재 Drive 클라이언트는 403 전체를 permission으로 취급한다. 오류 원인을 구분하고 읽기/동일 파일 갱신만 제한적으로 재시도한다. 응답 유실 시 새 파일 중복 생성 위험이 있는 POST는 자동 반복하지 않는다. |
| [Drive API 사용 한도](https://developers.google.com/workspace/drive/api/guides/limits) | 지수 증가 대기와 매번 새 무작위 지연으로 동시 재시도를 분산하고 횟수를 제한한다. | 짧은 bounded backoff와 테스트용 시간 제어를 적용할 계획. 한도 증액·과금·Google 프로젝트 권한 변경은 필요 없다. |
| [Readwise Reader 2025-12 업데이트](https://readwise.io/reader/update-dec2025) | 제품은 Offline v2에서 더 명확한 제어와 전용 오프라인 문서 화면을 강조한다. 이는 공급자의 제품 설명이며 독립 성능 검증은 아니다. | 서버 저장·번역 완료·Drive 업로드·기기 다운로드가 다른 상태임을 계속 구분한다. 새로운 기능 수보다 실제 읽을 수 있는 사본과 실패 복구를 우선한다. |
| [Android Emulator CLI](https://developer.android.com/studio/run/emulator-commandline) | Windows 가속은 WHPX를 사용하며 -accel-check로 확인할 수 있다. 비가속 실행은 느리고 지원되지 않는 모드로 설명된다. | 현재 SDK에 emulator/system-images/AVD가 없고 HypervisorPlatform InstallState=2. 사용자가 원격 접속 중이므로 OS 기능 켜기·재부팅으로 검증 환경을 바꾸지 않는다. 현재 화면 검증은 IAB의 모바일 뷰포트로 범위를 명시한다. |
| [W3C Name, Role, Value](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html) | 입력란·버튼·링크의 이름과 역할을 보조기술이 판별할 수 있어야 한다. | 실제 접근성 트리에서 이름이 없는 검색·정렬·보기·글 열기·더보기·새 항목 입력을 확인했다. 화면에 있는 문구와 연결하거나 아이콘 목적을 이름으로 제공한다. 전체 WCAG 준수 판정은 아니다. |
| [tRPC 11 splitLink](https://trpc.io/docs/client/links/splitLink) | 작업 조건에 따라 별도 terminating link로 요청을 분리할 수 있다. | 서버 AI 제한 90초와 앱 전체 제한 30초가 맞지 않았다. research.ask만 독립 httpLink/120초, 일반 요청은 batch/30초로 분리했다. 응답 헤더 이후 본문이 멈춰도 제한이 적용된다. |
| [Google Sign-In 원본 모듈](https://react-native-google-signin.github.io/docs/original) | silent sign-in도 네트워크 실패할 수 있고, 현재 사용자 확인과 access token 캐시 갱신은 별도 동작이다. 동시 인증 작업에는 IN_PROGRESS 오류도 있다. | 기존 Drive 전역 실행 잠금은 새 계정도 이전 작업을 기다리게 했다. 세션·서재별 중복 방지, SDK 비대화형 호출의 20초 대기 제한, token 전후 계정 재확인, 이전 세션 진행·결과 폐기를 추가했다. 대화형 로그인에는 시간 제한을 넣지 않는다. |
| [Mozilla Readability README](https://github.com/mozilla/readability/blob/main/README.md) | content는 추출된 HTML, textContent는 태그 없는 본문이다. charThreshold 500은 최소 기준이며 최대 본문 제한이 아니다. isProbablyReaderable은 거짓 양성·음성이 가능한 휴리스틱이고 별도 HTML 정화가 권장된다. | 현재 파서는 DOM 복사본·DOMPurify·상대 URL 기준 주소를 사용하고 스크립트를 실행하지 않는다. 본문 절단 문제를 고치겠다며 500자 값을 늘리는 변경은 근거가 없다. 이번 검토에서는 추출기를 유지하고 번역 전후 및 전체 사본 검증을 구분한다. |

## 현재 실행 화면 감사

일회용 QA 계정의 한국어 테스트 자료만 사용한다. 사용자 실제 자료는 변경하지 않는다. 390×844 뷰포트에서 캡처 후 저장한 PNG를 열어 확인했다.

1. 홈 (`.local/improvement-2026-10-23/01-home-before.png`): 모바일 하단 메뉴와 읽기 카드가 보인다. 접근성 트리에서 상단 두 아이콘 메뉴의 이름과 새 아이템 입력란의 이름이 비어 있다. 읽기 경로는 보이지만 보조기술에서 목적을 알기 어렵다.
2. 글 열기 (`.local/improvement-2026-10-23/02-reader-before.png`): 내부 읽기 화면으로 이동하고 내 서재로 돌아가는 버튼이 명확하다. 테스트 글의 제목은 콘텐츠 탭에서 보이지 않고 본문만 표시된다. 원래 저장 목록과 연결해 인식하기 어렵다는 개선 후보이며 다른 글 유형에서도 확인한다.
3. 다시 발견 (`.local/improvement-2026-10-23/03-rediscover-before.png`): 390×844에서 필터가 줄바꿈되고 글·읽음·다시 보기·관련 자료 경로가 보인다. 가로 넘침은 캡처에서 발견하지 않았다. 이 화면은 기능 변경 없이 유지한다.
4. 수정 후 홈 (`.local/improvement-2026-10-23/04-home-after.png`): 실제 배포 페이지의 접근성 트리에서 ‘옵션 보기’, ‘정렬’, ‘새로운 아이템’, ‘저장한 글 읽기’, ‘더 보기’를 확인했다. 검색란 이름은 후속 빌드에서 재확인할 항목이다.
5. 수정 후 텍스트 읽기 (`.local/improvement-2026-10-23/05-reader-after.png`): 콘텐츠 상단에 저장한 제목이 표시되고 접근성 heading으로도 확인했다. 링크 글에는 기존 제목 표시가 있어 텍스트 글 영역만 수정했다.

스크린샷만으로 대비·키보드·스크린리더 전체 준수를 주장하지 않는다. 앱 네이티브 화면 실행과 모바일 크기 웹 화면을 구분한다. 후속 구현·검증 결과를 이 문서와 세션 계획에 추가한다.

## 21:35 중간 검증

- 서버 읽기 위치: 기기 MMKV에 먼저 저장, 동일 글의 스크롤 병합, 전송 중인 값의 정확한 사본을 재시작 후에도 재사용. 서버는 기존 위치와 비교한 뒤 SQLite immediate transaction으로 저장한다. 다른 기기의 위치와 충돌하면 양쪽 값을 남기고 선택을 기다린다. 서버 시계·기기 시각만으로 최신을 추정하지 않는다. 읽기 위치에는 offset·최대 50자 앵커·백분율만 추가 보관한다.
- 응답 유실·새 스크롤·재시작·45초 응답 정지·로그아웃·늦게 도착한 조회·권한 거절·충돌 선택을 검사한 읽기 위치 테스트 11개 통과. 실제 React hook 검사 4개에서 복원 전 잘못된 저장 차단, 첫 스크롤을 과거 위치로 오인하지 않음, 의도적 스크롤 저장, 웹 실패 후 재시도를 확인했다.
- 배포한 HTTPS에서 `node scripts/verify-reading-recovery.mjs` 7개 검사 통과. 구버전 클라이언트 호환, 익명·타 계정 거절, 동시 저장의 단일 성공과 충돌, 명시적 재선택, 입력 제한을 확인하고 임시 계정을 삭제했다.
- 설치된 TanStack Query 5.90.2의 subscribed 옵션과 Expo Router 57의 useIsFocused export를 실제 소스에서 확인했다. 홈·수집·그룹 본문/활동·질문 화면의 반복 조회를 화면 초점에 연결했다. 실제 QueryClient를 사용하는 가상 DOM 검사에서 화면 이탈 시 31초 동안 조회가 없고 복귀 시 갱신됨을 확인했다.
- Drive HTTP 오류/재시도 및 기존 cloud 검사 14개, 요청 deadline 검사 5개 통과. Drive 계정별 동기화·지연 응답 폐기·SDK 정지 복구와 기존 인증 회귀 검사 8개도 통과했다. 실제 Google Drive 읽기 재검증에서 글 6개·Markdown 6개·모든 글 해시·지식 묶음 검증이 통과했고 lastError는 비어 있었다 (`.local/improvement-drive-live.json`).
- 웹 빌드·재시작 완료. APK는 아직 0.4.1이며 이 세션의 네이티브 변경은 최종 빌드·배포 전이다. 기능 단위 검사 결과를 Android 화면 실행 완료로 해석하지 않는다.

## 21:45 추가 확인

- 실제 tRPC 클라이언트를 사용한 가상 전송 검사 2개: 일반 조회는 0.5초에 끝나고 동시에 보낸 AI 요청은 45초 후 정상 완료한다. AI에는 batch가 붙지 않고 인증 헤더는 양쪽 모두 유지된다. 일반 응답의 본문 정지도 30초 제한으로 종료된다. 이 검사는 시간을 가상으로 진행했으며 실제 모델 성능 측정이 아니다.
- 첫 구현 묶음은 로컬 `aed68f1`, 비공개 GitHub `0aa801e`에 보관했다. 양쪽 Git tree가 `82d0788769f3d977b9818dbed4d6edf83e89aebb`로 같고 원격 personal HEAD도 다시 읽어 확인했다. 뒤이은 전송 모듈 분리와 추가 검사는 다음 커밋 대상이다.
- 남은 검증: Android 최종 버전 빌드·인증서 및 내려받기 확인, 검색란 접근성 이름의 배포 화면 확인, 전체 변경에 맞는 최종 회귀 검사, QA 계정 정리와 데이터 백업·보고서 마감. 사용자 원격 세션과 OS 설정은 그대로 유지한다.

## 21:55 통신 복구 보완

- [MDN AbortSignal.timeout](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static)을 확인했다. timeout은 실행 환경의 활성 시간 기준이며 작업 완료 시 타이머를 명시적으로 취소해야 한다면 AbortController와 setTimeout/clearTimeout을 사용할 수 있다. 정지된 앱에서도 30초 뒤 작업이 실행된다는 보장은 하지 않는다.
- Drive는 기존에 취소 신호만 전달했다. 토큰·전송·본문을 하나의 제한된 작업으로 묶고, 신호를 무시하는 전송도 호출자에게는 종료되게 했다. 시간이 지난 토큰으로 파일 생성을 시작하지 않는다. 읽기는 제한적으로 재시도하고 응답을 잃은 생성 요청은 반복하지 않는다.
- 추가된 Drive 가상 검사 3개를 포함하여 공유 모듈 검사 22개가 통과했다. 모바일 전체는 92개 검사 통과. 실제 Android 런타임의 절전·타이머 동작을 실행해 확인한 결과는 아니다.
- 모바일 테스트의 React Testing Library와 jsdom 의존성을 명시했다. 기존 lockfile 패키지 해석은 유지하고 모바일 importer 2개만 추가했다.

## 22:00 화면·전력·초대 흐름 검토

- 배포한 검색란의 접근성 이름을 확인했다. 390×844 화면에서 ‘태양전지’ 검색은 QA 자료 2개를 반환했고, 없는 검색어에는 검색어 단축·필터 해제 안내가 표시됐다. 저장한 `06-search-after.png`를 열어 배치를 확인했다. 검색 결과 없음 안내는 이미 적절해 유지했다.
- 반복 조회 전체 호출 지점을 다시 찾아 통합 목록·카드·글 상세·본문·Drive 상태 화면의 초점 제어를 추가했다. 앞서 수정한 수집·그룹·연구 화면과 함께 적용하며 저장/수정 전송 coordinator는 화면 이동으로 멈추지 않는다.
- [Expo KeepAwake 문서](https://docs.expo.dev/versions/latest/sdk/keep-awake/)는 hook 소유 컴포넌트가 mount된 동안 화면 켜짐을 유지한다고 설명한다. 읽기 화면이 stack에 남아 있는 동안 설정 화면에서도 화면 켜짐이 유지될 수 있어, 읽기 화면에 초점이 있을 때만 해당 컴포넌트를 mount한다. 노트북의 전원 설정은 변경하지 않았다.
- [Tailscale 장치 공유 문서](https://tailscale.com/kb/1084/sharing)에서 네트워크 접속은 별도의 공유·접근 정책에 따른다는 점을 확인했다. 현재 그룹 만들기/초대 화면에는 이 전제 안내가 없어 웹·Android에 추가했다. mykeep 그룹 초대만으로 Tailscale 접속 권한이 생기지 않는다고 명시한다. 실제 서버 공유나 접근 권한은 변경하지 않았다.

## 22:03 배포 중간 확인

- Android 0.4.2(versionCode 7) Release 빌드·기존 인증서 v2/v3 서명 확인. 62,985,736바이트, SHA-256 `3c1ddd8ead34551a25c23c8f627c3e4e992c6962ec0dfc45785f90f807d4b65d`. 소스 `4a0dfe0e654bfa568ad254b6a7fbdf9d3b08a187`, 실제 APK 안에 읽기 위치 저장소·새 RPC 경로가 포함됐다. 설치나 Android 화면 실행 검증은 아니다.
- `MYKEEP_EXPECT_APK=1 node scripts/verify-mykeep-app.mjs` 통과. 익명 APK 다운로드 거절, 네이티브 키의 필요한 API 접근과 제한 키의 거절, 메모 충돌 보호, 실제 로그인 다운로드와 빌드 파일의 바이트 단위 일치를 확인하고 임시 계정을 정리했다.
- 실제 모델에 합성 자료 2건을 비교하도록 요청해 4개 주장과 유효한 인용을 받았다. 이는 인용 ID가 제공된 문단을 가리킨다는 검사이며 모든 문장의 의미적 정확성을 자동으로 입증하지 않는다.
- 실제 긴 문서 번역은 4,513자 입력·12절·7묶음으로 22.7초에 완료됐다. 12절·각 숫자·표·코드·링크를 보존했고 숨긴 원문 표식은 결과에 없었다. 임의의 웹사이트가 항상 전체 본문을 제공한다는 증거는 아니다.
- 대기 제한을 보완한 Drive 클라이언트로 실제 자료 6건/Markdown 6건·모든 본문 해시·지식 묶음을 다시 확인했다. 오류는 없었다.
- 소스는 로컬 `4a0dfe0`와 비공개 GitHub `cec3060`의 tree `44deef6c263e6c78a123f0a72a9d670742eccbc5`가 같고, 원격 personal HEAD도 다시 확인했다. 전체 두 시간 작업은 계속 진행 중이다.

## 22:06 복원 점검

- 웹의 그룹 접속 안내를 실제 390×844 화면에서 확인하고 `07-groups-after.png`를 저장·열람했다. QA 계정 2개와 자료 3개를 정리했다.
- 새 스냅샷 `.local/backups/full/snapshot-2026-10-23T13-05-42-779Z`는 15개 파일·북마크 7개·에셋 1개다. `.local/restored-042-20261023` 새 폴더에 복원해 모든 파일의 SHA-256, DB·큐의 SQLite 무결성, DB 목록 수를 재검사했다. 운영 데이터와 설정을 교체하지 않았다.
- 복원본을 운영 서버로 실행하거나 사용자 비밀번호로 로그인하는 검사는 하지 않았다. 설정·인증 키 사본은 스냅샷에 포함되지 않는 기존 정책과 제한을 유지한다.
- 백업 이후 웹·검색·worker 프로세스와 웹·검색 상태 검사가 정상이다. 아직 두 시간 개선 세션의 최종 종료 판정은 하지 않았다.
