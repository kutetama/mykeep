# mykeep 0.5.14 Obsidian 내보내기

2026-10-24 · Android 0.5.14 / versionCode27 · 소스 `11caec9067dbaa6d99759ca2a50e6f2f89f27b9a`

이전 서버 리더의 [BookmarkLinkPreview.tsx](../../../apps/mobile/components/bookmarks/BookmarkLinkPreview.tsx)에는 API 기반 Markdown 복사가 있었지만 현재 로컬 리더에는 빠져 있었다. [로컬 리더](../../../apps/mobile/app/local/[id].tsx)에 복사를 복원하고, [Markdown·ZIP 생성](../../../apps/mobile/lib/localFirst/obsidian.ts)과 [Android 복사·공유](../../../apps/mobile/lib/localFirst/obsidianNative.ts)를 연결했다. 서버·번역 API·Drive 연결 없이 폰에 저장한 한 글을 내보낸다.

## 사용법과 범위

1. 글을 열고 **더보기 → Obsidian으로 내보내기**를 누른다.
2. Android 저장·공유 창에서 ZIP을 저장한다.
3. 압축을 풀고 `.md` 파일과 `attachments` 폴더를 함께 Obsidian 보관함에 넣는다. 상대 경로 관계를 유지한다.

텍스트·코드를 붙여넣으려면 **더보기 → Markdown 복사**를 쓴다. 원문·이미 저장된 번역·요약·메모와 출처·태그 등 메타데이터를 내보내며, 복사의 이미지는 텍스트 자리표시자다. 이미지 파일은 ZIP에 정확한 로컬 바이트로 포함한다. 번역이 없는 글에 새 번역을 만들거나 저장 자료를 바꾸지 않는다. 필요한 로컬 이미지가 없으면 ZIP을 만들지 않고 본문 재수집을 안내한다. 텍스트 복사는 계속 가능하다.

전체 보관함의 vault 동기화나 mykeep 가져오기·복원 형식은 아니다. 본문 수집이 완료되지 않았다면 현재 보관된 내용과 미완료 안내를 내보낸다.

## 확인한 결과

- [모바일 검사 기록](obsidian-0514/mobile-tests.txt): 321개 / 43개 파일 통과. 추가 회귀 검사 19개가 이 총합에 포함된다. TypeScript와 변경 소스 lint/format도 통과했다.
- [네이티브 검증 JSON](obsidian-0514/native-verification.json): 네트워크를 끈 Android 에뮬레이터의 예시 계정에서 실제 `expo-clipboard`를 읽어 원문·저장된 번역·코드·메모·태그와 이미지 자리표시자를 확인했다. 이미지 데이터나 내부 이미지 주소가 복사되지 않은 것도 확인했다.
- [실제 공유 ZIP](obsidian-0514/sample-export.zip): 독립적인 AdmZip CRC 검사 통과, 23,168바이트. PNG 21,619바이트가 로컬 이미지와 정확히 일치하고 원문·저장된 번역의 상대 이미지 링크 2개가 같은 첨부 파일을 가리킨다. 코드·링크·태그·메모도 보존했다.
- [APK 검증 JSON](obsidian-0514/apk-verification.json): 50,544,495바이트, SHA-256 `e3e4dd7fca9996b707ab61043dbb55d80fc415c05dfafcc3381bafec7f95f312`. 기존 인증서의 v2/v3 서명, 현재 런타임 소스와 검수·배포 source map 일치, 배포 번들의 검수 코드 미포함을 확인했다.
- [UI 검수](obsidian-0514/ui-review.md): 실제 하단 재촬영 후 이번 내보내기 확장에 한해 `ship`. [밝은 더보기](obsidian-0514/menu-light.png), [320dp·글자 1.3배·어두운 더보기](obsidian-0514/menu-dark-small-font.png), [실제 스크롤 하단](obsidian-0514/menu-dark-small-bottom.png), [복사 안내](obsidian-0514/copy-feedback.png), [Android 공유 창](obsidian-0514/zip-share-sheet.png), [공유 창 종료 안내](obsidian-0514/zip-feedback.png)를 남겼다. PNG·XML 8쌍과 파일 해시는 [manifest](obsidian-0514/manifest.json)에 있다.

기존 [PRODUCT.md](../../../apps/mobile/PRODUCT.md)·[DESIGN.md](../../../apps/mobile/DESIGN.md)와 [0.5.11 더보기 캡처](screenshots/06-reader-menu.png)를 대조했다. 종이색·잉크색·청록색, 타이포그래피, 둥근 하단 모달과 기존 도구·삭제·닫기 경로를 유지하는 확장이다. `DESIGN.md`와 `.impeccable` 파일은 바꾸지 않았다.

## 검증 한계와 종료 상태

Android 공유 창은 취소했다. 공유 창이 열리고 ZIP이 생성된 것까지 확인했으며 외부 앱 전달·파일 저장 완료나 실제 Obsidian 앱 가져오기를 확인한 것은 아니다. 실제 Google OAuth·Drive 파일 왕복·ChatGPT 번역과 물리 휴대폰 검증도 수행하지 않았다.

종료 전 예시 계정을 로그아웃하고 실제 0.5.14 APK로 복원해 [Google 로그인 화면](obsidian-0514/production-login.png)을 확인한 뒤 에뮬레이터를 종료했다. 이번 결과로 [기존 사용성 보고서](REPORT.md)의 U02–U07이나 실사용자 검증을 완료 처리하지 않는다.
