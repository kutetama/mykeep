---
name: mykeep Android
description: 모은 자료를 담고, 다시 찾고, 차분히 읽는 손안의 종이 서재
colors:
  paper: rgb(247, 248, 244)
  ink: rgb(23, 45, 42)
  card: rgb(255, 255, 255)
  teal: rgb(22, 115, 107)
  on-teal: rgb(255, 255, 255)
  sage: rgb(232, 240, 235)
  muted: rgb(237, 241, 236)
  muted-ink: rgb(83, 103, 96)
  rule: rgb(218, 227, 219)
  field-line: rgb(186, 201, 191)
  danger: rgb(172, 46, 37)
  dark-paper: rgb(23, 45, 42)
  dark-ink: rgb(237, 244, 239)
  dark-card: rgb(31, 55, 48)
  dark-teal: rgb(87, 197, 181)
  dark-on-teal: rgb(23, 45, 42)
  dark-sage: rgb(42, 65, 57)
  dark-muted-ink: rgb(183, 202, 191)
  dark-rule: rgb(58, 82, 72)
  dark-field-line: rgb(74, 100, 88)
  dark-danger: rgb(255, 155, 144)
  scrim: rgba(0, 0, 0, 0.3)
typography:
  headline:
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
  title:
    fontSize: 26px
    fontWeight: 700
    lineHeight: 36px
  list-title:
    fontSize: 17px
    fontWeight: 600
    lineHeight: 24px
  body:
    fontSize: 17px
    fontWeight: 400
    lineHeight: 24px
  reader-body:
    fontSize: 17px
    fontWeight: 400
    lineHeight: 28.05px
  support:
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  label:
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
  action:
    fontSize: 17px
    fontWeight: 500
    lineHeight: 28px
  filter:
    fontSize: 15px
    fontWeight: 500
    lineHeight: 20px
rounded:
  sm: 8px
  media: 10px
  xl: 12px
  2xl: 16px
  full: 9999px
spacing:
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "8": 32px
  "1.5": 6px
components:
  button-primary:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.on-teal}"
    typography: "{typography.action}"
    rounded: "{rounded.full}"
    padding: 8px 20px
    height: 48px
  button-primary-dark:
    backgroundColor: "{colors.dark-teal}"
    textColor: "{colors.dark-on-teal}"
    typography: "{typography.action}"
    rounded: "{rounded.full}"
    padding: 8px 20px
    height: 48px
  button-secondary:
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.full}"
    padding: 8px 20px
    height: 48px
  button-capture:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.on-teal}"
    typography: "{typography.action}"
    rounded: "{rounded.xl}"
    padding: 10px 20px
    height: 56px
  chip-selected:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.on-teal}"
    typography: "{typography.filter}"
    rounded: "{rounded.full}"
    padding: 4px 12px
    height: 48px
  chip-tonal:
    backgroundColor: rgb(22 115 107 / 0.15)
    textColor: "{colors.ink}"
    typography: "{typography.filter}"
    rounded: "{rounded.full}"
    padding: 4px 12px
    height: 48px
  chip-tonal-dark:
    backgroundColor: rgb(87 197 181 / 0.30)
    textColor: "{colors.dark-ink}"
    typography: "{typography.filter}"
    rounded: "{rounded.full}"
    padding: 4px 12px
    height: 48px
  button-delete:
    textColor: "{colors.danger}"
    typography: "{typography.action}"
    rounded: "{rounded.full}"
    padding: 8px 20px
    height: 48px
  icon-button:
    rounded: "{rounded.full}"
    size: 48px
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: 12px 16px
    height: 48px
  bottom-nav:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted-ink}"
    typography: "{typography.label}"
    height: 64px
  library-row:
    textColor: "{colors.ink}"
    typography: "{typography.list-title}"
    padding: 16px 0
  library-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: 16px
  settings-section:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    padding: 12px 16px
    height: 64px
  reader-toolbar:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    height: 64px
  reader-note:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: 16px
  code-block:
    backgroundColor: "{colors.dark-paper}"
    textColor: "{colors.dark-ink}"
    rounded: "{rounded.media}"
    padding: 14px
---

# Design System: mykeep Android

## Overview

**Creative North Star: "손안의 종이 서재"**

손안의 종이 서재는 따뜻한 바탕 위에 출처와 글을 차분하게 놓는다. 담기·다시 찾기·읽기는 동등한 핵심 작업이며, 종이·잉크·청록으로 이어온 mykeep의 기존 브랜드를 승인된 통합 시안으로 확장한다.

텍스트 중심 목록과 얇은 구분선으로 자료의 맥락을 먼저 보여 준다. 사진은 사용자가 저장한 본문에 있을 때만 나타나며, 읽기 화면은 긴 원문과 사용자가 정한 서식을 중심에 둔다.

**Key Characteristics:**

- 종이색 바탕, 짙은 녹색 잉크, 절제한 청록색 선택 표시
- 그림자보다 여백·구분선·톤 차이로 구획
- 48dp 이상 조작 영역과 의미가 드러나는 아이콘 이름
- 목록을 기본으로, 카드·읽기 서식·도구 배치는 사용자 선택 유지

이 문서는 2026-10-24의 최종 소스에서 추출한 Android 시스템이다. 기준은 [승인 통합 시안](../../docs/design/mykeep-mobile-integrated-2026-10-24.png)과 [표면 계약](.impeccable/surfaces/apps-mobile-app-local-index-tsx.md)이다. 시안은 사용자가 고른 ImageGen 결과이며 실제 앱 캡처가 아니다. 시각 시스템 추출 기준은 0.5.8 / versionCode 21, 추출 기준 소스는 `f5ed9af623f14c808823440ddea54c03481f1e59`이다. 네이티브 시각 검수·실제 Google/Drive/ChatGPT OAuth·배포 승격의 통과를 이 문서가 증명하지 않는다.

## Colors

소스의 RGB가 규범이며, 위 토큰은 globals.css와 theme/colors.ts의 값이다. 아래 이름은 역할을 설명한다.

### Primary

- **깊은 청록 — teal:** 선택된 필터·주요 저장 행동·활성 탐색·본문 링크. on-teal을 함께 쓴다.
- **밝은 청록 — dark-teal:** 어두운 화면의 같은 역할. dark-on-teal과 짝을 이룬다. 로고 표식도 어두운 화면에서 이 색으로 틴트한다.

### Neutral

- **종이 — paper / dark-paper:** 전체 배경. 어두운 화면도 순수 검정보다 짙은 녹색으로 읽기 분위기를 잇는다.
- **잉크 — ink / dark-ink:** 제목·본문·기본 아이콘. card / dark-card는 카드·입력·설정 묶음의 표면이다.
- **연한 세이지 — sage / dark-sage, muted:** 보조 영역과 눌림 상태. muted-ink / dark-muted-ink는 출처·날짜·도움말이다.
- **구분선 — rule / dark-rule:** 목록과 고정 도구 경계. field-line / dark-field-line은 입력 외곽선이다.
- **삭제 — danger / dark-danger:** 오류와 삭제 문구에만 사용한다. scrim은 더보기 모달 뒤 차광이다.

**The State Has a Name Rule.** 선택·수집·번역·동기화 상태는 색과 함께 한국어 문구로 표시한다. 연결됨을 번역 성공이나 동기화 완료로 표현하지 않는다.

## Typography

**Display / Body Font:** Android 기본 시스템 산세리프. 별도 브랜드 글꼴은 로드하지 않는다. 본문은 기본·명조(serif)·고정폭(monospace) 중 선택할 수 있다. 프런트매터의 px는 스니펫 호환 표기이며, 네이티브 텍스트는 React Native 크기와 시스템 글꼴 확대를 따른다.

### Hierarchy

- **Headline:** 브랜드·화면 이름. **Title:** 읽기 제목. **List title:** 두 줄까지의 자료 제목.
- **Body:** 설정과 일반 UI. **Reader body:** 기본 크기(17sp), 줄 간격 배수(1.65), 문단 아래 여백(16dp). 사용자는 크기(12–24), 줄 간격(1.2–2.5)을 바꾼다.
- **Support / Label:** 미리보기·도움말과 출처·날짜·탐색 이름. 내용 길이는 줄 수와 유연한 너비로 처리한다.
- **Action / Filter:** 동작 버튼과 필터. 굵기·선택 상태를 함께 써 계층을 만든다.

**The Reader Owns the Rhythm Rule.** 읽기 본문은 사용자 크기·줄 간격·글꼴 설정을 따른다. 화면 정리를 위해 이 제어를 제거하지 않는다.

## Layout

세로 Android 화면과 위·아래 안전 영역을 기준으로 한 단일 열이다. 보관함·검색·설정은 좌우 여백(20dp), 읽기는 여백(24dp)을 쓴다. 간격은 위 spacing 계열을 재사용한다. 좁은 화면의 선택지는 줄바꿈하며, 입력 화면은 키보드를 고려해 스크롤한다. 별도의 데스크톱 중단점은 정의하지 않는다.

헤더와 하단 탐색은 최소 높이(64dp), 아이콘 버튼과 보통 버튼·필터는 최소 영역(48dp), 큰 담기 버튼은 최소 높이(56dp)다. 하단 읽기 도구는 항목당 최소 영역(64×64dp)이다. 2026-10-26 수정 소스는 가로 스크롤 대신 실측 폭과 시스템 글자 배율에 맞는 개수를 배치하고 나머지를 더보기에 둔다. 설정한 도구 순서를 유지하며 더보기·글자는 항상 접근할 수 있다. 글자가 아주 크면 두 버튼을 각각 한 줄에 배치하고 세로 공간을 늘린다. 좌우·하단 안전 영역을 지킨다. 컴포넌트 토큰의 height는 고정 절단값이 아니라 코드의 최소 높이를 요약한다. 긴 문구와 글꼴 확대 시 내용이 자랄 수 있어야 한다. 이 수정은 다음 APK 반영 대기이며 실제 Android 시각 검수 전이다.

보관함은 검색·필터·이어서 읽기·최근 자료와 하단 세 탭·담기 진입으로 이어진다. 텍스트 목록이 기본값이고 카드 보기는 사용자 설정이다. 상세 화면은 출처·제목·저장 상태·원문/번역 선택·본문·하단 도구 순서다. 읽기 위치는 복귀 시 보존한다.

## Elevation & Depth

구현된 로컬 화면에는 표면 그림자가 없다. 카드와 설정 묶음은 바탕 톤, 목록은 얇은 하단 선으로 구획한다. 더보기는 위 모서리가 둥근 하단 모달이며 뒤 차광과 네이티브 fade로 계층을 표현한다. 버튼은 Android ripple, 일반 누름 영역은 muted 배경으로 반응한다. 별도의 커스텀 이동·확대 애니메이션이나 시간 토큰은 없다.

**The Flat Paper Rule.** 정지한 자료 표면에는 그림자를 추가하지 않는다. 구분선·바탕 톤과 여백으로 경계를 만든다.

## Shapes

입력·큰 버튼은 xl, 카드·메모·설정 묶음·모달 위 모서리는 2xl을 쓴다. 보통 버튼과 필터는 full 형태다. 목록 자체는 둥근 카드로 강제하지 않는다. 0.5.22의 이미지 미수집 정책에 맞춰 다음 수정에서는 목록 썸네일도 제거한다. 본문 코드 블록은 media 모서리·패딩(14dp), 짙은 잉크 바탕과 밝은 글자로 두 테마에서 일정하게 표시한다.

## Components

### Buttons

주요 행동은 청록색 채움, 보조 행동은 잉크색의 옅은 외곽선, 필터의 미선택은 청록색 틴트다. 기본·작은 버튼은 full, 담기는 xl이다. 비활성은 불투명도(0.5), 처리 중에는 진행 문구와 함께 중복 실행을 막는다. 아이콘만 있는 버튼에도 한국어 접근성 이름을 붙인다. 네이티브는 플랫폼 포커스와 ripple을 사용한다. sidecar의 HTML은 미리보기용 번역이며, :hover·:focus-visible는 미리보기 조작을 위한 표기다.

### Chips

보관함·검색 필터는 같은 최소 터치 영역을 유지한다. 선택은 primary 채움과 접근성 selected 상태, 미선택은 tonal로 구별한다. 필터를 작은 비조작 장식 태그처럼 만들지 않는다.

### Cards / Containers

목록은 출처·날짜, 제목, 문맥, 수집 상태, 선택적 메모·태그 순이다. 검색 중에는 일치 문맥과 청록색 강조를 보여 주고 장식 썸네일을 추가하지 않는다. 사용자가 카드 보기를 고르면 같은 정보에 card 표면·2xl 모서리·안쪽 여백을 적용한다. 빈 상태·수집 대기·수집 실패·다른 수정본은 독립된 문구다.

### Inputs / Fields

card 표면과 field-line 외곽선, xl 모서리, 패딩(12×16dp)을 사용한다. 라벨과 오류를 문구로 제공하고, URL·메모·API 주소/모델/키를 구분한다. 키는 보안 입력이다. 긴 메모 입력은 높이가 늘며 키보드 위에서 접근할 수 있어야 한다.

### Navigation

보관함·검색·설정의 세 탭에 이름과 선형 아이콘을 함께 쓴다. 활성은 청록색 아이콘과 굵은 이름, 비활성은 muted-ink 이름이다. 아이콘 기본 크기(22dp)와 선 두께(1.8)를 유지한다. 읽기 화면에는 뒤로·상단 더보기와 하단 읽기 도구를 둔다.

2026-10-26 사용자 지시에 따라 Android 뒤로가기는 보관함을 기준으로 한다. 읽기·설정·검색·저장에서 누르면 보관함으로 돌아가고 보관함에서 누르면 종료한다. 상단 뒤로도 보관함으로 이동하며 공유·직접 진입 시 방문 기록이 없어도 같은 목적지를 사용한다. 화면을 벗어나면 해당 뒤로가기 구독을 해제한다. 소스/React 검사만 완료했으며 실제 Android의 뒤로가기·종료 확인은 다음 빌드에서 수행한다.

### Grouped settings

계정과 보관 / 읽기와 화면 / 번역 / 데이터 관리로 묶고, 각 행은 아이콘·이름·상태 요약·펼침 표시를 갖는다. 한 섹션씩 펼치며 expanded 상태를 전달한다. 읽기·AI·Drive로 들어온 경로는 해당 섹션을 열고 보이게 이동한다. 글꼴·크기·줄 간격·도구 순서/숨김·테마·목록/카드·정렬·열기 방식·메모 기능을 접힌 구조 안에 유지한다. 이미지 화질은 이미지 미수집 정책에 따라 더 이상 제공하지 않는다.

### Reader, ownership & deletion

0.5.22는 URL 저장 폼의 링크만 / 본문도 저장 선택을 제공한다. 64dp 이상 높이의 라디오 행과 기존 색·타이포그래피를 사용하고 선택 설명을 접근성 힌트로 전달한다. 실제 보관 내용은 목록·상세·글 정보에 표시하며 본문 수집 대기/실패와 의도적인 링크만 저장을 구분한다. 링크만 항목은 주소와 본문 추가 동작을 제공한다. 기존 본문 중복 저장은 자료를 삭제하지 않는다. Android 가상 기기에서 밝은 테마와 어두운 테마·배율1.3의 폼과 리더를 검수했다. 실제 OS 공유 메뉴 미검증 범위를 명시한 판정은 [ship](../../docs/research/MOBILE-0522.md)이다.

같은 날 추가 지시에 따라 0.5.22 본문 저장은 원문과 코드 블록을 포함하며 이미지를 수집하지 않는다. 저장 선택 설명과 설정의 ‘저장할 내용’에서 이 범위를 알리고 화질 선택은 제공하지 않는다. 기존 저장 이미지도 정리하되 원문·번역문·메모와 코드 안의 이미지 문법 예시는 유지한다. Drive 이전 이미지 사본은 이미지 없는 사본 검증 뒤 삭제한다. 아래 배포 버전의 이미지 검수 기록은 과거 동작에 관한 증거다.

0.5.21부터 번역 중 다른 화면으로 이동하면 하단 탐색 위의 낮은 상태 안내에서 글 제목·진행·대기 개수를 확인한다. 완료 안내는 저장된 번역으로 연결하고, 실패·중단 안내도 글로 돌아가는 경로를 제공한다. 종료 상태의 안내만 닫을 수 있으며 안내를 닫아도 글은 삭제하지 않는다. 읽는 중인 글의 진행 표시는 리더에만 표시해 중복을 피한다. 진행 경과를 매초 스크린 리더에 반복 안내하지 않는다. 기존 원문 우선 열기와 사용자의 원문/번역 선택을 유지한다.

Android의 시스템 작업 알림은 번역 실행 중에만 유지하고 완료 뒤 서비스를 종료한다. 시스템 중단 뒤에는 완료했다고 표시하거나 AI를 자동 재호출하지 않는다. 밝은 테마와 어두운 테마·글자 배율1.3, 실제 작업의 화면 이동/중단 복원 경로를 검수했다. 이번 범위의 판정은 ship이며 [근거와 실제 검증 범위](../../docs/research/mykeep-usability-2026-10-24/BACKGROUND-0521.md)에 기록한다.

0.5.22 이전의 본문 이미지 검수는 당시 data URI 렌더링과 실패 안내에 관한 기록이다. 현재 보관함은 이미지를 수집하거나 표시하지 않는다.

### 2026-10-26 사용성 보완 · 다음 APK 대기

보관함의 기본 필터는 ‘안 읽은 글’, 검색은 읽은 글을 포함한 전체·본문·링크만·메모·코드다. 검색어 없이도 유형을 탐색하고 빈 결과에서 검색어를 지우지 않고 전체로 넓힌다. 모두 읽은 보관함에는 읽은 글로 이동하는 동작을 제공한다.

메모·제목·태그 편집은 안전 영역과 키보드 스크롤을 갖춘 별도 화면에서 한다. 계정별 초안을 기기에 남겨 화면을 나갔다가 이어 쓰며, 같은 필드가 다른 곳에서 바뀌면 덮어쓰지 않는다. 저장소 쓰기 실패 때만 닫기 전 유실 가능성을 안내한다. 담기 화면도 URL·메모·저장 방식 초안을 보존하고 늦게 도착한 공유 링크로 입력을 덮어쓰지 않는다. 초안은 Drive 동기화 대상이 아니다.

링크만 기록에는 ‘출처 열기’를 바로 제공한다. 글별 수집 대기와 실패를 구분하며 실패에만 재시도를 제공한다. 원문·번역 선택 상태를 접근성 속성으로 전달한다. 화면 켜짐 유지는 읽기 화면이 활성일 때만 적용한다.

Google 로그인은 스크롤을 지원하고, 일반 버튼은 긴 문구를 줄바꿈하며 역할·비활성 상태를 전달한다. 입력란 이름은 접근성 이름으로도 사용한다. 설정 진행·결과는 해당 작업 가까이에 배치하고 Google/ChatGPT 연결, 번역 AI 선택, Drive 동기화 완료를 구분한다. API 설정을 읽기 전에는 입력·저장을 막고 URL·모델 오류는 입력란 옆에서 설명한다.

[전면 점검 기록과 검증 한계](../../docs/research/UX-AUDIT-2026-10-26.md)에 근거를 남겼다. 코드와 React 회귀 검사는 완료했으며 실제 Android 시각·키보드·TalkBack 검수와 APK 배포는 다음 빌드 지시 후 진행한다.

원문만 저장되거나 번역 AI가 none인 상태는 정상 상태다. 원문을 읽게 하고 번역 AI 선택 진입을 제공한다. none / 직접 설정 API / ChatGPT는 명시적으로 선택하며, 로그인·실제 번역 성공·Drive 동기화 상태를 따로 표시한다. 0.5.11부터 ChatGPT 모델은 GPT-6 Luna로 고정하며 모델 목록과 선택 단계를 제공하지 않는다. 고정 모델 표시는 이용 가능 여부를 검증했다는 뜻이 아니다. ChatGPT 연결의 전송 범위 안내는 요청한 글의 텍스트이며 코드·이미지를 보내지 않는다는 현재 구현의 설명을 유지한다.

개별 삭제는 더보기에서 확인 대화상자를 거치고 원문·번역·메모와 Drive 삭제 상태 범위를 알린다. 전체 삭제는 데이터 관리 안에 두며 원문·번역·이미지·메모 삭제와 로그인/설정 유지 범위를 알린다. 로그아웃과 Drive 끄기는 자료 삭제로 표현하지 않는다. 자료는 폰에 먼저 보관되고 앱을 삭제하면 폰 자료도 지워진다는 안내를 유지한다. 사진과 본문은 사용자 저장 콘텐츠이며 제품 장식 자산이 아니다. 정적 raster의 출처와 해시는 [provenance](../../docs/design/provenance.json)에 기록한다.

## Do's and Don'ts

### Do:

- **Do** 원문·출처·메모와 저장 상태를 텍스트로 남긴다.
- **Do** 목록 기본값과 카드 선택, 글꼴·줄 간격·도구 배치 설정을 함께 유지한다.
- **Do** AI 미선택과 원문만 있는 상태를 정상적인 보관·읽기 경험으로 제공한다.
- **Do** 삭제 범위를 확인 문구에 명시하고 개별 삭제와 전체 삭제를 구분한다.
- **Do** 테마·텍스트 확대·긴 제목·키보드·안전 영역을 실제 Android에서 점검한다.

### Don't:

- **Don't** 빈 자료에 장식용 기사 사진이나 생성 콘텐츠를 제품 데이터처럼 채우지 않는다.
- **Don't** Google 로그인·Drive 연결·번역 AI·번역 성공을 하나의 완료 상태로 합치지 않는다.
- **Don't** 번역 실패·미선택·한도 초과 때 다른 유료 API로 자동 전환하지 않는다.
- **Don't** 그룹 공유·공개 서비스나 검증하지 않은 OAuth 성공을 이미 제공되는 기능처럼 표현하지 않는다.

