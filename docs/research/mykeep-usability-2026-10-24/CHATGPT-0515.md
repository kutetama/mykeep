# mykeep 0.5.15 ChatGPT 응답 보완·진단

2026-10-24 · Android 0.5.15 / versionCode28 · 런타임 소스 `76945207377cf010d00dc24e39c30fc74f70e53b`

사용자가 0.5.14의 설정 화면에서 짧은 번역 테스트도 ‘ChatGPT 번역이 중단되었습니다. 완성본을 저장하지 않았습니다’로 실패한 화면을 제공했다. 이 문구는 이전 코드에서 HTTP 성공 응답을 읽은 뒤 `response.completed`를 확인하지 못했거나 최종 본문이 비어 있을 때 발생한다. 화면만으로 두 조건이나 사용자 계정의 실패 원인을 확정할 수 없다. 기존 검증은 가상 응답을 대상으로 했으며 실제 계정 추론 성공을 검증한 것이 아니었다.

## 변경

- `response.output_text.done`의 완성 텍스트를 해당 출력·내용 인덱스의 부분 delta 대신 사용한다. 여러 부분은 인덱스 순으로 합쳐 중복·도착 순서 차이를 피한다.
- SSE의 CR·LF·CRLF 줄바꿈과 첫 BOM을 읽는다. 여러 data 줄은 한 이벤트로 합친다.
- `stream_empty`(0바이트), `stream_no_events`(수신했지만 이벤트 없음), `stream_incomplete`(완료 신호 없음), `output_empty`(완료했지만 본문 없음), `output_refused`(거절)를 구분한다.
- 오류의 ‘진단 CG15’에는 HTTP 상태·수신 바이트·파싱한 이벤트 수·완료 여부·본문 글자 수·고정된 단계 이름만 넣는다. 임의의 이벤트 이름·원문·모델 응답·거절 본문·인증정보를 표시하거나 서버로 자동 업로드하지 않는다.

완료된 텍스트 이벤트만으로는 성공이 아니다. **`response.completed`가 있어야 하며**, 최종 응답에 빈 output이나 거절이 있으면 앞서 받은 부분 번역을 성공으로 저장하지 않는다. GPT-6 Luna (`gpt-6-luna`), 공개 `POST /v1/responses`, `store:false`, `stream:true`를 유지한다. 모델 목록 조회, 자동 API/과금 경로 전환, 자동 재로그인·자격증명 삭제를 추가하지 않는다. 원문과 저장 설정은 유지한다.

근거: [OpenAI Models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference), [Responses streaming events](https://developers.openai.com/api/reference/resources/responses/streaming-events), [Errors and recovery](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery). 조사한 [Expo Android 전달 순서 수정 #42161](https://github.com/expo/expo/pull/42161)의 변경은 설치된 Expo 57.0.25 코드에 이미 있으므로 사용자 실패 원인으로 단정하지 않았다.

## 검증

모바일 전체 **332개/43개 파일** 통과. 새 회귀 검사 11개 중 기존 코드에서 9개가 실패했고 수정 후 모두 통과했다. 완료 텍스트·인덱스 순서·바이트 단위 분할과 줄바꿈·빈 응답·완료 누락·빈 최종 본문·거절·알 수 없는 이벤트 이름의 비노출과 기존 자격증명 보존을 다룬다. TypeScript와 변경 소스 lint/format도 통과했다.

Android 실제 `expo/fetch`와 루프백 가상 서버의 **33개/33개**를 통과했다. Wi-Fi와 모바일 데이터를 끄고 에뮬레이터의 ADB reverse만 사용했다. 무효한 예시 토큰은 메모리에만 두었고 전송 시 제거했다. 모든 요청이 Luna·stream:true·store:false이며 각 경우 한 번만 요청했음을 확인했다.

| 경우 | 결과 |
|---|---|
| 정상 SSE·MIME 대소문자·MIME 누락 | 완료 본문 반환 |
| 완료 텍스트 이벤트 후 completed·CR 전용 줄바꿈 | 완료 본문 반환 |
| 빠른 단일 쓰기 응답 20회 | 20회 모두 완료 본문 반환 |
| 빈 응답 | 0B·0 이벤트·완료 없음의 `stream_empty` |
| created/in_progress 뒤 종료·부분 본문·done만 수신 | `stream_incomplete`, 성공 본문 반환 안 함 |
| 빈 completed·거절 | `output_empty`·`output_refused`, 부분 번역 저장 안 함 |
| HTTP 200 사용량 오류 JSON·HTML | 기존 권한/형식 오류로 구분 |

[네이티브 결과](chatgpt-0515/native-results.json), [APK 검증](chatgpt-0515/apk-verification.json), [테스트 기록](chatgpt-0515/mobile-tests.txt), [파일 해시](chatgpt-0515/manifest.json)를 보존한다. APK 50,552,687바이트의 SHA-256은 `94f1cf0e1eef4d9c6ca684b7ad1b5afd52c7ffe65144703859dd730098bb5ddf`다. 기존 인증서 v2/v3 서명, 런타임 소스와 배포 source map 일치, 검수 번들의 동일 ChatGPT 소스, 배포 번들의 검수 코드 미포함을 확인했다. 검수 후 실제 0.5.15 APK로 복원하고 Google 로그인 화면을 확인한 뒤 에뮬레이터를 종료했다.

![Android 가상 응답 33개 검사](chatgpt-0515/native-transport-summary.png)

## 남은 확인

**사용자 실패의 원인은 아직 확정하지 않았다.** 실제 OAuth·실제 ChatGPT 계정 추론·Drive 업로드나 물리 휴대폰을 검사하지 않았다. 0.5.15를 덮어 설치하고 같은 짧은 번역 테스트를 실행해야 한다. 실패 시 CG15의 수신량·이벤트 수·완료 여부·본문 글자 수·단계를 통해 빈 전송, 완료 전 종료, 완료 후 본문 문제를 구분한다. 사용자 원문이나 토큰을 요구하지 않는다. 이번 결과로 실제 번역 성공이나 기존 사용성 보고서의 미완료 과제를 완료 처리하지 않는다.
