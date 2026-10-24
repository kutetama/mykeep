# mykeep 0.5.13 병렬 검증

2026-10-24. 사용자가 보고한 ‘ChatGPT 스트림 응답이 올바르지 않습니다’ 오류와 남은 검증을 대상으로 번역 통신, 계정·Drive, 로컬 저장 흐름을 나누어 점검했다. 물리 휴대폰·실제 사용자 계정·호스트 네트워크 설정은 조작하지 않았다.

## 확인한 결함과 수정

### ChatGPT 응답

기존 오류는 HTTP 성공 응답을 받은 뒤 Content-Type 문자열과 body를 검사하는 지점에서 발생한다. 가상 정상 SSE에 대소문자가 다른 MIME, MIME 누락, 다른 MIME을 붙이면 같은 오류가 발생했다. HTTP 200 JSON 오류나 HTML도 같은 문구로 합쳐졌다. 사용자의 실제 응답 헤더·본문을 확보한 것은 아니므로 신고 원인을 특정 MIME으로 확정하지 않는다.

수정본은 응답의 실제 SSE 프레이밍을 확인한다. 정상 스트림이면 헤더 표기에 관계없이 읽되, `response.completed`와 검증된 최종 assistant 본문이 있어야 성공이다. HTTP 200 JSON의 권한·사용량 오류는 알려진 코드에 해당하는 안전한 문구로 바꾼다. HTML·예상하지 못한 JSON·빈 body·미완료 스트림은 성공으로 저장하지 않는다. 원시 응답·토큰을 오류 메시지에 포함하지 않는다. 전체 스트림 4MB·120초, JSON 오류 100KB 제한을 둔다.

모델은 사용자 지정대로 `gpt-6-luna`로 고정한다. 모델 목록을 호출하거나 실패를 다른 모델·직접 API로 우회하지 않는다. [OpenAI 구독 사용 공유 문서](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)의 공개 Responses API, `store:false`, `stream:true`, 완료 이벤트 요구를 유지한다.

### 계정별 Drive 동기화

네이티브 Google 인증 Promise가 끝나지 않으면 전역 단일 작업이 새 계정의 동기화까지 기다리게 하는 결함을 재현했다. 자동 인증·토큰 조회·캐시 갱신에는 각 20초, 사용자가 진행하는 권한 동의에는 120초 대기 한도를 두었다. 계정 세대·연결 세대·Drive 사용자별로 진행 중 작업을 관리한다. 같은 연결의 중복 호출은 합치며, 계정 전환·해제·재연결 뒤 작업은 이전 요청에 묶이지 않는다.

한도를 넘겼다고 네이티브 인증 창 자체가 강제 종료되지는 않는다. 이후 도착한 결과가 현재 연결·동기화 시각·오류 상태에 반영되지 않도록 검증한다. 폰의 원문·이미지·코드·메모·기존 설정은 유지한다.

## 자동 검사 결과

전체 모바일 테스트 **302개 / 41개 파일**과 TypeScript·변경 소스 lint/format 검사를 통과했다. 이번에 추가한 38개 검사는 기존 검사에 포함되며 별도 총합으로 더하지 않는다.

| 병렬 작업 | 이번 추가 검사 | 범위와 결과 |
|---|---:|---|
| 번역 통신 | 8개 | MIME 대소문자·누락·잘못된 표기의 정상 SSE, HTTP 200 사용량 오류, HTML·비스트림 JSON 거절, body 없음. 이전 코드에서 8개 실패 후 수정본 통과. |
| 계정·Drive | 25개 | 로그인과 Drive 동의 분리, 최소 `drive.file` 권한, 401 갱신·거절, 403 권한·용량, 연결 해제·계정 변경 중 결과 차단, 잘못된 내려받기 시 로컬 자료 보존, AI 설정 분리와 자동 API 우회 금지. 20/120초 대기와 계정별 작업 결함 회귀 포함. |
| 로컬 저장 | 5개 | 리다이렉트 후 기준 URL·원문·코드·링크·중복 제거된 이미지 저장과 복원·검색, A→B→A 수집 결과 차단과 재시도, 재수집 실패 시 기존 글·번역·동시 편집 메모 보존, 번역 중 원문·이미지 변경 시 이전 결과 차단. |

HTTP와 네이티브 Google 어댑터를 가상으로 제공한 통합 검사다. 실제 계정의 OAuth, 파일 업로드, 특정 웹사이트의 수집 성공률을 증명하지 않는다. 로컬 검사도 Android의 이미지 디코딩·물리 스크롤 성능을 대신하지 않는다.

## Android 실제 통신 모듈 점검

점검용 엔트리는 실제 `ChatGptClient`와 Android `expo/fetch`를 사용한다. 인증정보는 메모리의 무효한 예시 값이며 SecureStore·OAuth·계정 조작은 금지했다. 요청은 호스트의 루프백 가상 응답 서버로만 전달하고 Authorization 헤더는 보내지 않는다. 에뮬레이터의 Wi-Fi·모바일 데이터를 끄고 해당 에뮬레이터의 ADB reverse 연결만 사용한다.

6개 가상 응답을 모두 통과했다. 정상 본문은 ‘가상 번역 성공’이라는 예시 문장이다. 실제 ChatGPT 번역 성공 기록은 아니다. 모든 요청이 `gpt-6-luna`, `stream:true`, `store:false`를 사용하는지도 확인했다.

| 가상 응답 | Android 결과 |
|---|---|
| 정상 `text/event-stream` | 분할 UTF-8과 최종 완료 이벤트를 읽어 예시 본문 반환 |
| `Text/Event-Stream; charset=utf-8` | 대소문자가 달라도 정상 완료 |
| Content-Type 없음 | 실제 SSE 구조로 정상 완료 |
| HTTP 200 사용량 오류 JSON | `subscription_sharing_usage_limit_exceeded`와 사용 한도 안내로 분류 |
| HTTP 200 HTML | `unexpected_response_format`, `html`로 거절 |
| delta만 있고 완료 이벤트 없음 | 중단 오류, 성공 본문 반환 안 함 |

[안전한 결과 JSON](recheck-0513/native-results.json), [APK 검증 정보](recheck-0513/apk-verification.json), [검사 요약](recheck-0513/mobile-tests.txt), [파일 SHA-256 목록](recheck-0513/manifest.json)을 보존한다. 검수 APK는 에뮬레이터에만 설치했으며 실제 배포 APK로 복원한 뒤 Google 로그인 화면과 versionCode26·versionName0.5.13을 확인했다. 검수용 코드·무효 예시 자격증명이 배포 번들에 포함되지 않은 것도 확인했다.

배포 소스 커밋은 `fed384880998edb5edd5b415fe1128d2d3e96212`다. APK는 49,970,809바이트, SHA-256 `9c2832c548bdacc2bff952045a81c5eae44c8df9ef4ca153ee70169aa78e834f`이며 기존 인증서의 v2/v3 서명을 유지했다. 배포 source map의 저장소·ChatGPT·네이티브 Drive 소스와 실제 파일이 일치한다.

![Android 실제 expo/fetch 가상 응답 검사](recheck-0513/native-transport-top.png)

![HTML과 미완료 응답의 안전한 거절](recheck-0513/native-transport-bottom.png)

![실제 배포 APK 복원 후 Google 로그인 화면](recheck-0513/production-login.png)

## 남은 검증과 개선

- 실제 휴대폰 계정에서 Google 로그인, Drive 권한 동의와 파일 왕복 동기화, ChatGPT 구독 허용과 Luna 번역을 각각 확인해야 한다. 로그인 완료와 번역·동기화 성공은 별도 판정한다.
- 실제 웹·X의 접근 제한과 첨부 형식별 수집률, 긴 글·이미지·코드의 제스처 충돌과 물리 기기 스크롤 성능, TalkBack은 추가 검증이 필요하다.
- [기존 사용성 보고서](REPORT.md)의 U01 목록 갱신은 0.5.12에서 수정했다. U02 ‘전체’ 의미, U03 메모 진입·제목, U04 실패 목록, U05 삭제 복구, U06 용량 표시, U07 분류 가설은 이번 통신·자료 보존 검증만으로 완료 처리하지 않는다.
- 실제 사용자 3–5명의 저장·찾기·읽기 과제 관찰과 그룹 공유 기능 구현은 남아 있다.
