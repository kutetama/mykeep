---
name: mykeep Android
description: 모은 자료를 담고, 다시 찾고, 차분히 읽는 손안의 종이 서재
colors:
  paper: rgb(249, 249, 246)
  ink: rgb(37, 44, 42)
  card: rgb(255, 255, 255)
  teal: rgb(38, 105, 96)
  on-teal: rgb(255, 255, 255)
  sage: rgb(236, 240, 237)
  muted: rgb(239, 241, 237)
  muted-ink: rgb(99, 110, 104)
  rule: rgb(222, 227, 222)
  field-line: rgb(132, 146, 139)
  danger: rgb(172, 46, 37)
  dark-paper: rgb(24, 28, 27)
  dark-ink: rgb(233, 236, 233)
  dark-card: rgb(31, 36, 34)
  dark-teal: rgb(119, 187, 172)
  dark-on-teal: rgb(24, 28, 27)
  dark-sage: rgb(39, 47, 43)
  dark-muted-ink: rgb(165, 177, 170)
  dark-rule: rgb(54, 65, 59)
  dark-field-line: rgb(104, 124, 112)
  dark-danger: rgb(255, 155, 144)
  scrim: rgba(0, 0, 0, 0.3)
typography:
  headline:
    fontFamily: Pretendard-SemiBold, sans-serif
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
  title:
    fontSize: 32px
    fontWeight: 600
    lineHeight: 43px
  list-title:
    fontFamily: Pretendard-SemiBold, sans-serif
    fontSize: 17px
    fontWeight: 600
    lineHeight: 24px
  body:
    fontFamily: Pretendard-Regular, sans-serif
    fontSize: 17px
    fontWeight: 400
    lineHeight: 24px
  reader-body:
    fontSize: 17px
    fontWeight: 400
    lineHeight: 28.05px
  reader-publication:
    fontFamily: MaruBuri-Regular, serif
    fontSize: 18px
    fontWeight: 400
    lineHeight: 30.6px
  reader-plain:
    fontFamily: Pretendard-Regular, sans-serif
    fontSize: 17px
    fontWeight: 400
    lineHeight: 28.05px
  support:
    fontFamily: Pretendard-Regular, sans-serif
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  label:
    fontFamily: Pretendard-Regular, sans-serif
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
  action:
    fontFamily: Pretendard-SemiBold, sans-serif
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
  filter:
    fontFamily: Pretendard-Regular, sans-serif
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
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
    rounded: "{rounded.xl}"
    padding: 8px 16px
    height: 48px
  button-primary-dark:
    backgroundColor: "{colors.dark-teal}"
    textColor: "{colors.dark-on-teal}"
    typography: "{typography.action}"
    rounded: "{rounded.xl}"
    padding: 8px 16px
    height: 48px
  button-secondary:
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.xl}"
    padding: 8px 16px
    height: 48px
  button-capture:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.on-teal}"
    typography: "{typography.action}"
    rounded: "{rounded.xl}"
    padding: 10px 20px
    height: 56px
  filter-selected:
    textColor: "{colors.teal}"
    typography: "{typography.filter}"
    padding: 8px 12px
    height: 48px
  filter-idle:
    textColor: "{colors.muted-ink}"
    typography: "{typography.filter}"
    padding: 8px 12px
    height: 48px
  button-delete:
    textColor: "{colors.danger}"
    typography: "{typography.action}"
    rounded: "{rounded.xl}"
    padding: 8px 16px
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
    padding: 20px 0
  library-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: 16px
  settings-section:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    padding: 16px 0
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
    padding: 13.6px
---

# Design System: mykeep Android

## Overview

**Creative North Star: "손안의 종이 서재"**

손안의 종이 서재는 따뜻한 중립 바탕 위에 출처와 글을 차분하게 놓는다. 담기·다시 찾기·읽기는 동등한 핵심 작업이며, mykeep의 이름과 로고·종이·잉크·청록을 유지하면서 2026-10-26 사용자의 미니멀 디자인 요청에 맞춰 색 면과 반복 강조를 줄인다.

텍스트 중심 목록과 얇은 구분선으로 자료의 맥락을 먼저 보여 준다. 2026-10-27 수첩·출판물 방향은 제목부터 읽히는 목록, 저장일별 작은 구분, 본문 크기에 맞는 문단과 소제목 간격으로 반영한다. 주요 저장 행동과 선택 상태에 청록을 남기고 설정·읽기의 도구는 평평한 행과 간격으로 구분한다. UI는 프리텐다드, 읽기 제목과 본문은 사용자가 고른 글꼴과 간격을 따르며 이미지를 수집하거나 표시하지 않는다.

**Key Characteristics:**

- 중립 종이색과 잉크색, 절제한 청록색 선택 표시
- 그림자보다 여백·구분선·톤 차이로 구획
- 48dp 이상 조작 영역과 의미가 드러나는 아이콘 이름
- 프리텐다드 UI, 선택할 수 있는 프리텐다드·마루 부리 읽기 글꼴
- 목록을 기본으로, 카드·읽기 서식·도구 배치는 사용자 선택 유지

이 문서의 현재 규범은 2026-10-26 미니멀 개선에 2026-10-27 수첩·출판형 구현을 병합해 **0.5.23 / versionCode36**에 포함한 소스와 [표면 계약](.impeccable/surfaces/apps-mobile-app-local-index-tsx.md)이다. 기존 [승인 통합 시안](../../docs/design/mykeep-mobile-integrated-2026-10-24.png), 0.5.8 추출 소스 `f5ed9af623f14c808823440ddea54c03481f1e59`, 0.5.22 캡처는 이전 디자인의 비교 근거로 보존한다. 승인 시안은 ImageGen 결과로 실제 앱 캡처가 아니다. 0.5.23은 실제 제품 소스·리소스와 오프라인 합성 자료로 360dp 밝은 테마/글자1.0, 320dp 어두운 테마/글자2.0의 목록·읽기·도구를 검수했다. 이는 실제 Google/Drive/ChatGPT 또는 모든 기기·접근성·성능의 통과를 뜻하지 않는다. [0.5.23 검증과 최종 배포 상태](../../docs/research/MOBILE-0523.md)를 현재 증거로 사용하고 [미니멀 변경 기록](../../docs/research/MINIMAL-DESIGN-2026-10-26.md)과 [수첩·출판형 구현 당시 검증 범위](../../docs/research/notebook-editorial-2026-10-27/IMPLEMENTATION.md)는 과거 소스 단계 기록으로 보존한다.

## Colors

소스의 RGB가 규범이며, 위 토큰은 globals.css와 theme/colors.ts의 값이다. 아래 이름은 역할을 설명한다.

### Primary

- **깊은 청록 — teal:** 선택된 필터·주요 저장 행동·활성 탐색·본문 링크. 채워진 행동 버튼 위에서는 on-teal을 쓴다.
- **밝은 청록 — dark-teal:** 어두운 화면의 같은 역할. 채워진 버튼 위에는 dark-on-teal을 쓴다. 로고 표식도 어두운 화면에서 이 색으로 틴트한다.

### Neutral

- **종이 — paper / dark-paper:** 전체 배경. 밝은 종이색과 약하게 녹색 기운이 남은 짙은 중립색으로 긴 읽기를 받친다.
- **잉크 — ink / dark-ink:** 제목·본문·기본 아이콘. card / dark-card는 입력과 사용자가 고른 카드 보기의 표면이며, 설정 묶음은 배경에 평평하게 놓는다.
- **연한 세이지 — sage / dark-sage, muted:** 보조 영역과 눌림 상태. muted-ink / dark-muted-ink는 출처·날짜·도움말이다.
- **구분선 — rule / dark-rule:** 목록과 고정 도구 경계. field-line / dark-field-line은 입력 외곽선이다.
- **삭제 — danger / dark-danger:** 오류와 삭제 문구에만 사용한다. scrim은 더보기 모달 뒤 차광이다.

**The State Has a Name Rule.** 선택·수집·번역·동기화 상태는 색과 함께 한국어 문구로 표시한다. 연결됨을 번역 성공이나 동기화 완료로 표현하지 않는다.

## Typography

**Display / UI Font:** 앱에 포함한 Pretendard Regular와 SemiBold. 로드 지연·실패 시 시스템 글꼴로 즉시 표시하며 실행을 막지 않는다. 일반 UI와 입력은 Regular, 강조는 별도 SemiBold 파일을 쓴다. UI의 500·600·700 요청은 로드된 SemiBold(600) 파일로 매핑한다. 프런트매터는 실제 글꼴의 시각 굵기를 기록하며, 등록한 정적 파일을 쓰는 네이티브 렌더링에는 `fontWeight: normal`을 지정해 중복 합성을 피한다. 글꼴을 명시한 코드·미리보기의 서식은 덮어쓰지 않는다.

**Reader Font:** 시스템 / 프리텐다드 / 마루 부리 / 기본 명조 / 고정폭. 기존 기본값과 저장된 선택은 유지하며 새 글꼴을 강제로 적용하지 않는다. 프리텐다드·마루 부리는 Regular와 강조 파일을 함께 포함한다. 로드 실패 시 프리텐다드는 시스템, 마루 부리는 플랫폼 명조로 대체하고 설정에서 실패를 알린다. 코드 블록은 계속 고정폭이다. 프런트매터의 px는 스니펫 호환 표기이며, 네이티브 텍스트는 React Native 크기와 시스템 글꼴 확대를 따른다.

글꼴 파일은 실행 중 다운로드하지 않는다. 네 파일의 압축 전 합계는 4,489,428바이트이며 라이선스 전문을 오프라인 설정에서 읽을 수 있다. 0.5.23 APK에 네 파일의 원본 바이트가 포함되고 가상 기기에서 오프라인으로 로드되는 것을 확인했다. 프리텐다드17/1.65와 마루 부리18/1.7의 실제 화면도 확인했다. 출처·버전·해시는 [글꼴 자산 기록](assets/fonts/README.md)에 있다.

### Hierarchy

- **Headline:** 브랜드·화면 이름. **Title:** 읽기 제목. 본문 크기의 1.5배와 26 중 큰 값, 제목 행높이는 크기의 1.3배다. 프런트매터는 기본 본문 크기에서의 값이며 글꼴은 본문 선택과 실제 강조 파일을 따른다. 긴 제목은 줄임표로 자르지 않는다. **List title:** 두 줄까지의 자료 제목.
- **Body:** 설정과 일반 UI. **Reader body:** 기본 크기(17sp), 줄 간격 배수(1.65). 사용자는 크기(12–24), 줄 간격(1.2–2.5)을 바꾼다. 문단 아래 간격은 실제 본문 행높이의 0.65배, 소제목 위·아래 간격은 1.2배·0.35배다. 목록 항목 사이와 인용·코드 패딩도 같은 크기·행높이를 기준으로 계산한다.
- **Support / Label:** 미리보기·도움말과 출처·날짜·탐색 이름. 내용 길이는 줄 수와 유연한 너비로 처리한다.
- **Action / Filter:** 동작 버튼은 본문보다 작은 16/24 역할, 필터는 15/24 역할이다. 선택된 필터만 SemiBold·청록·밑줄을 함께 사용한다.

**The Reader Owns the Rhythm Rule.** 읽기 본문은 사용자 크기·줄 간격·글꼴 설정을 따른다. 화면 정리를 위해 이 제어를 제거하지 않는다.

출판형(`reader-publication`)과 담백형(`reader-plain`)은 읽기 설정에서 명시적으로 누를 때만 글꼴·크기·줄 간격 세 값을 바꾸는 프리셋이다. 앱 시작·자료 열기·업데이트 시 자동 적용하지 않는다. 출판형은 마루 부리와 줄 간격 1.70, 담백형은 프리텐다드와 줄 간격 1.65를 사용한다. 현재 세 값이 프리셋과 일치하지 않으면 ‘직접 설정’으로 표시하며 기존 슬라이더와 다섯 글꼴 선택을 유지한다. 조판 수치의 소스는 `lib/editorialTypography.ts`다.

## Layout

세로 Android 화면과 위·아래 안전 영역을 기준으로 한 단일 열이다. 보관함·검색·설정은 좌우 여백(20dp), 읽기는 여백(24dp)을 쓴다. 간격은 위 spacing 계열을 재사용한다. 좁은 화면의 선택지는 줄바꿈하며, 입력 화면은 키보드를 고려해 스크롤한다. 별도의 데스크톱 중단점은 정의하지 않는다.

헤더와 하단 탐색은 최소 높이(64dp), 아이콘 버튼과 보통 버튼·필터는 최소 영역(48dp), 큰 담기 버튼은 최소 높이(56dp)다. 하단 읽기 도구는 항목당 최소 영역(64×64dp)이다. 0.5.23은 가로 스크롤 대신 실측 폭과 시스템 글자 배율에 맞는 개수를 배치하고 나머지를 더보기에 둔다. 설정한 도구 순서를 유지하며 더보기·글자는 항상 접근할 수 있다. 글자가 아주 크면 두 버튼을 각각 한 줄에 배치하고 세로 공간을 늘린다. 좌우·하단 안전 영역을 지킨다. 컴포넌트 토큰의 height는 고정 절단값이 아니라 코드의 최소 높이를 요약한다. 긴 문구와 글꼴 확대 시 내용이 자랄 수 있어야 한다. 가상 기기의 360dp 밝은 기본 글자와 320dp 어두운 200% 글자에서 하단 도구 겹침이 없음을 확인했다. 앱은 세로 화면 고정이다.

보관함은 검색·필터·이어서 읽기·저장일별 자료와 하단 세 탭·담기 진입으로 이어진다. 날짜는 폰 시간대의 저장일이며 발행일로 해석하지 않는다. 최신순·오래된 순과 목록·카드 선택을 유지한다. 상세 화면은 제목·출처/저장일/보관 상태 한 묶음·원문/번역 선택·본문·하단 도구 순서다. 읽기 위치는 복귀 시 보존한다.

보관함 필터와 목록 위치는 계정별 기기 설정에 보관한다. 위치는 필터·정렬·목록/카드 조합마다 구분하고, 복귀 시 레이아웃과 콘텐츠 크기가 확인되면 유효한 범위로 복원한다. 사용자가 직접 스크롤하면 복원을 멈춘다. 계정 전환 뒤 이전 화면의 늦은 콜백은 저장하지 않는다. 화면 상태는 원문 데이터나 Drive 동기화 항목이 아니다.

## Elevation & Depth

구현된 로컬 화면에는 표면 그림자가 없다. 선택적 카드 보기는 바탕 톤, 목록과 설정 묶음은 얇은 하단 선과 간격으로 구획한다. 더보기는 위 모서리가 둥근 하단 모달이며 뒤 차광과 네이티브 fade로 계층을 표현한다. 버튼은 Android ripple, 일반 누름 영역은 muted 배경으로 반응한다. 별도의 커스텀 이동·확대 애니메이션이나 시간 토큰은 없다.

**The Flat Paper Rule.** 정지한 자료 표면에는 그림자를 추가하지 않는다. 구분선·바탕 톤과 여백으로 경계를 만든다.

## Shapes

입력·보통 버튼·큰 버튼·선택적 카드는 xl, 메모·모달 위 모서리는 2xl을 쓴다. 아이콘·작은 버튼은 full을 유지한다. 필터와 설정 묶음은 모서리 장식이 없는 평평한 행이다. 목록 자체를 카드로 강제하지 않으며 이미지 미수집 정책에 따라 썸네일을 표시하지 않는다. 본문 코드 블록은 media 모서리, 본문 크기의 0.8배 패딩, 짙은 잉크 바탕과 밝은 글자로 두 테마에서 일정하게 표시한다. 코드 크기는 본문의 0.88배와 12 중 큰 값이며 원래 공백과 줄바꿈을 유지한다.

## Components

### Buttons

주요 행동은 청록색 채움, 보조 행동은 field-line 외곽선, tonal 동작은 중립 muted 바탕이다. 기본·큰 버튼은 xl, 작은 버튼은 full을 쓴다. 담기 화면에서 보관함 복귀는 plain으로 두어 저장 행동을 먼저 보게 한다. 비활성은 불투명도(0.5), 처리 중에는 진행 문구와 함께 중복 실행을 막는다. 아이콘만 있는 버튼에도 한국어 접근성 이름을 붙인다. 네이티브는 플랫폼 포커스와 ripple을 사용한다. sidecar의 HTML은 미리보기용 번역이며, :hover·:focus-visible는 미리보기 조작을 위한 표기다. 패널에 글꼴 파일이 로드되지 않으면 스니펫의 시스템 대체 글꼴이 보인다.

### Chips

보관함·검색·원문/번역 선택은 공통 LocalFilter를 사용한다. 최소 48×48dp 영역을 유지하며 선택은 청록 글자·SemiBold·밑줄·접근성 selected 상태로, 미선택은 muted-ink 글자로 구별한다. 색 면을 제거하더라도 터치 영역은 줄이지 않는다. 좁은 화면과 큰 글자에서는 줄바꿈한다.

### Cards / Containers

목록은 제목, 짧은 문맥, 출처, 보관·수집 상태, 선택적 태그 순이다. 검색어가 없고 내 메모 표시를 켠 링크 자료에는 메모를 우선 문맥으로 보여 주며 같은 메모를 별도 행에 반복하지 않는다. 검색 중에는 일치 필드 이름과 문맥 강조를 유지한다. 날짜는 보관함에서 얇은 선이 있는 저장일 구분으로 한 번 표시하고, 검색 등 날짜 구분이 없는 행에는 기존 날짜를 남긴다. 반복되는 출처 장식 아이콘은 두지 않는다. 사용자가 카드 보기를 고르면 같은 정보에 card 표면·xl 모서리·안쪽 여백을 적용한다. 이어서 읽기는 제목·출처·읽던 위치를 남기고 목록과 중복되는 본문 미리보기를 생략한다. 빈 상태·수집 대기·수집 실패·다른 수정본은 독립된 문구다.

### Inputs / Fields

card 표면과 field-line 외곽선, xl 모서리, 패딩(12×16dp)을 사용한다. 라벨과 오류를 문구로 제공하고, URL·메모·API 주소/모델/키를 구분한다. 키는 보안 입력이다. 긴 메모 입력은 높이가 늘며 키보드 위에서 접근할 수 있어야 한다. 0.5.23 가상 검수에서 메모 초안의 닫기·재열기와 담기 URL·링크만 선택의 하드웨어 뒤로가기 후 재열기 복원을 확인했다.

### Navigation

보관함·검색·설정의 세 탭에 이름과 선형 아이콘을 함께 쓴다. 활성은 청록색 아이콘과 굵은 이름, 비활성은 muted-ink 이름이다. 아이콘 기본 크기(22dp)와 선 두께(1.8)를 유지한다. 읽기 화면에는 뒤로·상단 더보기와 하단 읽기 도구를 둔다.

2026-10-26 사용자 지시에 따라 Android 뒤로가기는 보관함을 기준으로 한다. 읽기·설정·검색·저장에서 누르면 보관함으로 돌아가고 보관함에서 누르면 종료한다. 상단 뒤로도 보관함으로 이동하며 공유·직접 진입 시 방문 기록이 없어도 같은 목적지를 사용한다. 화면을 벗어나면 해당 뒤로가기 구독을 해제한다. 0.5.23 가상 검수에서 글에서 뒤로가면 같은 보관함 행 좌표로 복원되고, 보관함에서 뒤로가면 런처로 돌아오는 것을 확인했다. 앱을 새로 실행한 뒤 필터·글꼴·목록 위치 보존도 확인했으며 OS 공유 진입을 포함한 모든 경로를 재검증한 것은 아니다.

### Grouped settings

계정과 보관 / 읽기와 화면 / 번역 / 데이터 관리로 묶고, 각 행은 아이콘·이름·상태 요약·펼침 표시를 갖는다. 한 섹션씩 펼치며 expanded 상태를 전달한다. 읽기·AI·Drive로 들어온 경로는 해당 섹션을 열고 보이게 이동한다. 글꼴·크기·줄 간격·도구 순서/숨김·테마·목록/카드·정렬·열기 방식·메모 기능을 접힌 구조 안에 유지한다. 이미지 화질은 이미지 미수집 정책에 따라 더 이상 제공하지 않는다.

2026-10-26 미니멀 개선에서 섹션의 별도 색 면과 둘레 모서리를 제거하고 얇은 하단 선으로 묶는다. 번역 소요 시간은 짧게 표시하며 요청·보완·첫 응답 수치는 ‘번역 정보’를 눌러 펼친다. 숫자·날짜 확인 경고와 원문 비교는 계속 직접 보인다. 본문의 Markdown 제목은 사용자 본문 크기에 비례한 완만한 단계와 위 여백을 사용하고 링크에는 밑줄을 남긴다.

### Reader, ownership & deletion

2026-10-27 읽기 화면은 선택한 서체의 제목을 먼저 놓고 그 아래 출처·저장일·실제 보관 상태를 짧게 묶는다. 번역 AI 이름은 더보기의 ‘번역 AI 설정’과 ‘글 정보’로 옮기되, AI 미선택 진입·진행·실패·검토 경고는 본문 가까이에 남긴다. 단순히 글을 열거나 서식을 바꾸는 동작은 AI를 호출하지 않는다.

본문 시작의 H1이 표시 제목과 공백 표기를 정돈한 뒤 정확히 같을 때만 `readerDisplayBody`가 화면용 문자열에서 생략한다. 한 줄 ATX·Setext H1을 지원하고, 대소문자·다른 제목·소제목·본문 뒤 제목·코드·모호한 서식은 보존한다. 제목만 있는 글도 유지한다. 원문·번역문 저장, 번역 입력, 검색, Markdown 복사, Obsidian 내보내기는 저장된 전체 본문을 사용한다.

상단 ‘집중 읽기’는 명시적인 화면 내 토글이다. 집중 모드에는 메모·더보기·글자 도구를 우선 배치하고 좁은 폭에서는 기존 용량 계산에 따라 메모도 더보기로 이동한다. 일반 읽기로 돌아오면 사용자가 설정한 도구 순서가 그대로 나타난다. 모든 도구와 내보내기는 더보기에서 접근하며 사용자 도구 설정을 덮어쓰거나 스크롤 중 자동으로 도구를 숨기지 않는다. 원문/번역 선택·오류 경고·스크롤 세션을 유지하고, 글을 새로 열면 일반 읽기에서 시작한다. 0.5.23 가상 검수에서 집중 읽기와 더보기 도구 접근을 확인했다. 실계정 번역이나 외부 공유·내보내기 전달 성공을 의미하지 않는다.

0.5.22는 URL 저장 폼의 링크만 / 본문도 저장 선택을 제공한다. 64dp 이상 높이의 라디오 행과 기존 색·타이포그래피를 사용하고 선택 설명을 접근성 힌트로 전달한다. 실제 보관 내용은 목록·상세·글 정보에 표시하며 본문 수집 대기/실패와 의도적인 링크만 저장을 구분한다. 링크만 항목은 주소와 본문 추가 동작을 제공한다. 기존 본문 중복 저장은 자료를 삭제하지 않는다. Android 가상 기기에서 밝은 테마와 어두운 테마·배율1.3의 폼과 리더를 검수했다. 실제 OS 공유 메뉴 미검증 범위를 명시한 판정은 [ship](../../docs/research/MOBILE-0522.md)이다.

같은 날 추가 지시에 따라 0.5.22 본문 저장은 원문과 코드 블록을 포함하며 이미지를 수집하지 않는다. 저장 선택 설명과 설정의 ‘저장할 내용’에서 이 범위를 알리고 화질 선택은 제공하지 않는다. 기존 저장 이미지도 정리하되 원문·번역문·메모와 코드 안의 이미지 문법 예시는 유지한다. Drive 이전 이미지 사본은 이미지 없는 사본 검증 뒤 삭제한다. 아래 배포 버전의 이미지 검수 기록은 과거 동작에 관한 증거다.

0.5.21부터 번역 중 다른 화면으로 이동하면 하단 탐색 위의 낮은 상태 안내에서 글 제목·진행·대기 개수를 확인한다. 완료 안내는 저장된 번역으로 연결하고, 실패·중단 안내도 글로 돌아가는 경로를 제공한다. 종료 상태의 안내만 닫을 수 있으며 안내를 닫아도 글은 삭제하지 않는다. 읽는 중인 글의 진행 표시는 리더에만 표시해 중복을 피한다. 진행 경과를 매초 스크린 리더에 반복 안내하지 않는다. 기존 원문 우선 열기와 사용자의 원문/번역 선택을 유지한다.

Android의 시스템 작업 알림은 번역 실행 중에만 유지하고 완료 뒤 서비스를 종료한다. 시스템 중단 뒤에는 완료했다고 표시하거나 AI를 자동 재호출하지 않는다. 밝은 테마와 어두운 테마·글자 배율1.3, 실제 작업의 화면 이동/중단 복원 경로를 검수했다. 이번 범위의 판정은 ship이며 [근거와 실제 검증 범위](../../docs/research/mykeep-usability-2026-10-24/BACKGROUND-0521.md)에 기록한다.

0.5.22 이전의 본문 이미지 검수는 당시 data URI 렌더링과 실패 안내에 관한 기록이다. 현재 보관함은 이미지를 수집하거나 표시하지 않는다.

### 2026-10-26 사용성 보완 · 다음 APK 대기

보관함의 기본 필터는 ‘안 읽은 글’, 검색은 읽은 글을 포함한 전체·본문·링크만·메모·코드다. 검색어 없이도 유형을 탐색하고 빈 결과에서 검색어를 지우지 않고 전체로 넓힌다. 모두 읽은 보관함에는 읽은 글로 이동하는 동작을 제공한다.

2026-10-27에는 보관함 상단에 ‘링크만’을 추가했다. 네 필터는 안 읽은 글·링크만·즐겨찾기·읽은 글 순서이며 기존 48dp 이상 밑줄 선택과 줄바꿈 배치를 사용한다. 링크만 모음과 검색은 같은 판정으로 읽은 링크·과거 링크를 포함하고 본문 수집 대기·실패는 제외한다. ‘읽은 링크 포함’을 개수 옆에 표시하고 빈 목록에서는 담기의 ‘링크만 저장’ 선택을 안내한다. 실제 네 필터의 좁은 화면·큰 글자 검수는 다음 요청 APK 빌드에서 진행한다.

메모·제목·태그 편집은 안전 영역과 키보드 스크롤을 갖춘 별도 화면에서 한다. 계정별 초안을 기기에 남겨 화면을 나갔다가 이어 쓰며, 같은 필드가 다른 곳에서 바뀌면 덮어쓰지 않는다. 저장소 쓰기 실패 때만 닫기 전 유실 가능성을 안내한다. 담기 화면도 URL·메모·저장 방식 초안을 보존하고 늦게 도착한 공유 링크로 입력을 덮어쓰지 않는다. 초안은 Drive 동기화 대상이 아니다.

링크만 기록에는 ‘출처 열기’를 바로 제공한다. 글별 수집 대기와 실패를 구분하며 실패에만 재시도를 제공한다. 원문·번역 선택 상태를 접근성 속성으로 전달한다. 화면 켜짐 유지는 읽기 화면이 활성일 때만 적용한다.

Google 로그인은 스크롤을 지원하고, 일반 버튼은 긴 문구를 줄바꿈하며 역할·비활성 상태를 전달한다. 입력란 이름은 접근성 이름으로도 사용한다. 설정 진행·결과는 해당 작업 가까이에 배치하고 Google/ChatGPT 연결, 번역 AI 선택, Drive 동기화 완료를 구분한다. API 설정을 읽기 전에는 입력·저장을 막고 URL·모델 오류는 입력란 옆에서 설명한다.

[전면 점검 기록과 검증 한계](../../docs/research/UX-AUDIT-2026-10-26.md)에 근거를 남겼다. 코드와 React 회귀 검사는 완료했으며 실제 Android 시각·키보드·TalkBack 검수와 APK 배포는 다음 빌드 지시 후 진행한다.

원문만 저장되거나 번역 AI가 none인 상태는 정상 상태다. 원문을 읽게 하고 번역 AI 선택 진입을 제공한다. none / 직접 설정 API / ChatGPT는 명시적으로 선택하며, 로그인·실제 번역 성공·Drive 동기화 상태를 따로 표시한다. 0.5.11부터 ChatGPT 모델은 GPT-6 Luna로 고정하며 모델 목록과 선택 단계를 제공하지 않는다. 고정 모델 표시는 이용 가능 여부를 검증했다는 뜻이 아니다. ChatGPT 연결의 전송 범위 안내는 요청한 글의 텍스트이며 코드·이미지를 보내지 않는다는 현재 구현의 설명을 유지한다.

개별 삭제는 더보기에서 확인 대화상자를 거치고 원문·번역·메모와 Drive 삭제 상태 범위를 알린다. 전체 삭제는 데이터 관리 안에 두며 원문·번역·메모·초안 삭제와 로그인/설정 유지 범위를 알린다. 로그아웃과 Drive 끄기는 자료 삭제로 표현하지 않는다. 자료는 폰에 먼저 보관되고 앱을 삭제하면 폰 자료도 지워진다는 안내를 유지한다. 정적 raster의 출처와 해시는 [provenance](../../docs/design/provenance.json)에 기록한다.

## Motion · 0.5.24 반영 (2026-10-29)

읽기 화면은 native stack의 짧은 fade로 열고 닫는다. Android 고유 뒤로가기 경로와 기존 보관함 위치 복원은 그대로 사용한다. 원문/번역 표시가 실제 바뀔 때만 160ms의 투명도 전환을 적용하며 ScrollView·본문 트리를 다시 만들거나 스크롤 위치를 0으로 되돌리지 않는다. 기존 픽셀 위치를 유지하는 범위이며 번역 길이가 다를 때 같은 문장을 찾아가는 기능은 아니다.

담기·메모 편집이 실제 저장된 뒤 체크 아이콘과 문구를 150ms로 확인시킨다. 6초간 표시하거나 닫기 버튼으로 끝내며 TalkBack에는 polite live region으로 알린다. 계정/자료를 구분하고 이전 알림을 디스크에 남기지 않는다. 본문 수집 대기와 기기 저장 성공을 문구로 구분한다.

시스템 동작 줄이기를 실시간으로 따르고, 아직 설정을 읽지 못한 동안에는 정지 상태를 쓴다. 화면 전환·본문·저장 안내·편집/더보기 모달에 적용한다. 이동/투명도 모션은 데이터 처리 완료를 기다리게 하거나 API 속도를 감추지 않는다. 0.5.24에서 소스 검사와 가상 기기의 표시·전환·저장 안내·동작 줄이기 반영을 확인했다. 물리 휴대폰의 프레임 속도는 측정하지 않았다. [검증 범위](../../docs/research/MOBILE-0524.md)를 따른다.

## 빠른 아카이브 · 0.5.26

사용자가 선택한 3번 시안을 실제 React Native 화면에 적용한다. 보관함 상단은 브랜드와 라벨별 진입, 제목과 담기, 바로 입력하는 검색, 전체 글·링크만·즐겨찾기 순서다. 읽음 상태는 필터 시트로 분리한다. 기본 목록은 17px 제목과 13px 출처·저장 방식·날짜·라벨 정보로 밀도를 높이고, 기존 카드 선택은 유지한다. 즐겨찾기 버튼은 항목 열기와 별도로 누른다.

라벨은 담기 또는 읽기 화면에서 여러 개 선택하거나 만든다. 선택은 적용할 때만 저장한다. ‘라벨별’에는 전체·라벨 없음·실제 지정한 라벨과 글 개수가 나온다. 제목은 UI용 Pretendard 32/43을 쓰며 본문은 사용자가 정한 글꼴·크기·행간을 따른다. 기존 선택이 없는 경우에만 MaruBuri20/1.85를 기본으로 사용한다. 상단 글자 설정과 기존 하단 도구를 함께 제공한다.

## Do's and Don'ts

### 보관함 공간 구분 · 0.5.27 반영 (2026-11-01)

검색 아래에 ‘글·메모’와 ‘링크 모음’을 나란히 배치하고 각각 현재 라벨의 삭제되지 않은 자료 개수를 표시한다. 두 컨트롤은 같은 폭·최소56dp 높이를 사용하고 긴 문구·확대 글자가 줄바꿈할 수 있게 둔다. 그 아래에는 ‘전체 보기’, 독립적으로 켜고 끄는 즐겨찾기, 읽음 상태 필터를 배치한다. 이 행도 줄바꿈을 허용한다. 기본 글꼴·종이색과 선택 배경의 기존 테마 토큰을 유지한다.

본문 저장이 완료되면 계산된 분류가 바뀌며, 원문이나 라벨을 복사해서 이동시키지 않는다. 완료 안내는 기존 저장 안내 컴포넌트로 6초간 표시하고 닫기·접근성 알림·시스템 동작 줄이기·계정 분리를 따른다. 라벨 선택·해제는 현재 공간을 유지한다. 글 안에서 라벨 모아보기를 누르면 해당 라벨의 전체 자료로 이동한다. 전체 자료 보기 복구 버튼은 검색·라벨·즐겨찾기·읽음 상태를 해제한다.

0.5.27에서 React/저장소 검사와 TypeScript·lint·format, API35 가상 기기의 실제 분류·필터·재실행 복원을 확인했다. 새 캡처는390dp 밝은 화면과320dp 어두운 화면/글자1.3을 다룬다. 실제 계정과 물리 휴대폰, 모든 키보드·접근성 조합은 재검증하지 않았다. [검증 범위](../../docs/research/MOBILE-0527.md)를 따른다.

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
