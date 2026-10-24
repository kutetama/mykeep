# mykeep 0.5.16 완성 번역 보존

2026-10-24 · Android 0.5.16 / versionCode29 · 런타임 소스 `96523085dd5e7454153670c5aca27311f74c802d`

## 관찰과 원인 범위

사용자가 제공한 CG15 화면: **HTTP 200 · 19,787B · 이벤트 39 · 완료 있음 · 본문 0자 · completed**. 전송 자체가 비거나 완료 신호 전에 끊긴 경우와 구분된다. 0자는 앱의 최종 추출 결과이며 이전 텍스트 이벤트도 비었음을 뜻하지 않는다. 사용자의 원시 응답·토큰은 받지 않았으므로 실제 output 배열과 내용 구조는 아직 확인하지 못했다.

코드에서 `response.completed.response.output`이 빈 배열이면 앞서 별도 done 이벤트로 받은 완성 본문까지 빈 문자열로 덮는 결함을 가상 응답으로 재현했다. 이번 수정은 재현된 이 결함을 해결한다. 사용자의 실제 응답도 같은 구조였다고 단정하지 않는다.

## 처리 규칙

- `response.output_text.done`, `response.content_part.done`, `response.output_item.done`의 완료된 assistant 메시지를 인덱스별로 누적한다. 출력 항목 완료 시 해당 항목의 부분 값을 최종 내용으로 교체해 중복을 피한다. 추론과 user 메시지는 번역 본문으로 읽지 않는다.
- 전역 `response.completed`가 확인되고 **모든 본문 부분이 done일 때만**, 빈 최종 배열에서 앞서 받은 완성 본문을 유지한다. 부분 delta만 있거나 일부 부분이 미완료면 회수하지 않는다.
- 명시적인 최종 메시지는 우선한다. 최종 빈 content·거절·잘못된 완료 상태를 이전 완성 본문으로 덮지 않는다. 어떤 단계에서든 확인한 거절은 실패로 유지한다.
- 최종 문자열이 실제 번역 경로의 JSON·세그먼트 ID·한국어·숫자 보존 검사를 통과해야 자료에 저장한다. 원문·코드·이미지 저장 형식, 계정 설정과 GPT-6 Luna 고정은 바꾸지 않는다. 다른 API로 우회하거나 자동 재로그인하지 않는다.

CG16은 수신 본문과 최종 본문의 길이를 분리하고 final output의 부재/빈 배열/항목 있음, 메시지·추론·텍스트 부분·역할 누락과 delta/text-done/part-done/item-done/기타 이벤트 수를 기록한다. 숫자와 고정 분류만 안내에 표시한다. 본문·추론 내용·임의의 이벤트 이름·서버 문자열·토큰을 포함하지 않는다. 서버로 진단을 자동 업로드하지 않는다. 설정 안내문에 `selectable`을 적용해 길게 눌러 복사할 수 있다.

공식 이벤트 형식과 완료 조건은 [OpenAI Responses streaming events](https://developers.openai.com/api/reference/resources/responses/streaming-events), [Sign in with ChatGPT: Models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)를 대조했다. 빈 최종 배열 회수는 본문의 done과 전역 완료를 모두 검증하는 이 번역 클라이언트의 규칙이며, 모든 부분 delta를 무조건 되살리는 규칙이 아니다.

## 검증

전체 **346개 테스트 / 43개 파일**, TypeScript와 변경 소스 lint/format 통과. 새 회귀 14개 중 이전 코드에서는 7개가 실패했다. 완료 텍스트·내용 부분·출력 항목과 빈/생략된 완료 output, 명시적 최종 메시지 우선, 부분·혼합 미완료·거절·추론·user 메시지 거절, 수신/최종 카운터 분리와 비밀 비노출을 검사한다. 실제 `translateSavedArticle` 경로에서 완료된 항목의 JSON으로 제목과 본문을 번역하는 가상 통합 검사도 통과했다.

실제 Android `expo/fetch`와 루프백 가상 서버에서 **42개/42개** 통과. 새 9개 경우는 빈 완료 배열의 text/part/item done 복원, output이 생략된 part/item done, 부분·거절·추론 전용·명시적 최종 빈 메시지의 거절이다. 기존 33개에는 빠른 단일 쓰기 응답 20개가 포함된다. 이 42개는 사용자의 실제 이벤트 39개를 재생한 것이 아니다.

Wi-Fi와 모바일 데이터를 끄고 에뮬레이터의 ADB reverse만 사용했다. 예시 토큰은 메모리에만 두고 전송 전 제거했다. 모든 경우 Luna·stream:true·store:false와 1회 요청을 확인했다. Google OAuth·기존 자료·실제 계정 자격증명은 검수 엔트리에서 접근하지 않았다.

[네이티브 결과](chatgpt-0516/native-results.json), [APK 검증](chatgpt-0516/apk-verification.json), [테스트 기록](chatgpt-0516/mobile-tests.txt), [파일 해시](chatgpt-0516/manifest.json)를 보존한다. APK는 50,630,511바이트, SHA-256 `c95c5555972cf3d7f15fcf285db832fe5d5640d77ea7b41a22fc1160a16f9d45`다. 기존 인증서의 v2/v3 서명, 현재 소스와 배포 source map, 검수 번들의 ChatGPT 소스 일치 및 배포 번들의 검수 코드 미포함을 확인했다. 검수 종료 후 실제 0.5.16 APK로 복원하고 Google 로그인 화면을 확인한 뒤 에뮬레이터를 종료했다.

![Android 가상 응답 42개 검사](chatgpt-0516/native-transport-summary.png)

## 사용자 기기에서 후속 확인

0.5.16 배포 후 사용자가 제공한 `7752.jpg` 화면에서 앱 버전 0.5.16과 **‘번역 연결을 확인했습니다: 이것은 테스트입니다.’**를 확인했다. 사용자 휴대폰의 실제 ChatGPT 연결로 짧은 번역 테스트가 성공한 후속 증거다. 에뮬레이터의 가상 응답 결과와 구분한다. 첨부 화면을 저장소에 복사하거나 사용자 계정·자료를 새로 열람하지 않았다.

앞의 APK 검증 JSON에서 실계정 추론이 false인 것은 배포 전 에이전트 검사 범위이며 그대로 유지한다. 후속 사용자 화면 확인은 이 절에 별도로 기록한다. 실제 원시 응답의 빈 output 여부는 여전히 확인하지 못했다. 긴 저장 글 전체 번역·숫자와 링크·코드·이미지의 실사용 보존, 실제 OAuth·Drive 업로드 및 기존 사용성 보고서의 미완료 과제까지 이 짧은 테스트만으로 완료 처리하지 않는다.
