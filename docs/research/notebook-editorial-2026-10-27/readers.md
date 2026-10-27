# 읽기 앱 벤치마크 근거

조사일: 2026-10-27. 대상: Readwise Reader, Instapaper, Matter. 공식 도움말·발표·제품 페이지·개발자 App Store 설명을 읽었다. 로그인한 앱의 직접 조작이나 Android 실기기 검사는 하지 않았다. 아래 공식 이미지 링크는 시각 비교용 원본이며, 이 기록 자체는 픽셀 치수를 측정한 결과가 아니다. Firecrawl 검색·현재 페이지 조회를 우선 사용했고 팀 호출 제한 이후 일부 페이지는 web 도구로 확인했다.

## 비교 결과

| 대상 | 확인한 사실 | mykeep에 적용할 해석 | 그대로 가져오지 않을 것 |
| --- | --- | --- | --- |
| Readwise Reader | 장문 읽기에서 동작이 많은 하단 바를 숨기고 진행률·서식 접근을 강조한다. 서체·크기·행간과 모바일 읽기 테마를 제공한다. 세로 페이지 방식은 텍스트 선택과 이동 제스처의 충돌을 줄이려는 설계다. [외형 도움말](https://docs.readwise.io/reader/docs/faqs/appearance) | ‘본문을 읽는 동안 도구의 시각적 비중을 낮춘다’는 가장 직접적인 근거. 글자 설정과 읽던 위치는 항상 쉽게 복원한다. | 현대형 바의 AI 입력창, 문서별로 많은 설정 메뉴. mykeep의 AI 미선택·간결한 읽기 목표와 맞지 않는다. |
| Instapaper | Aa에서 글꼴·크기·폭·행간·테마·양끝 정렬을 조절한다. Lyon이 기본이며 플랫폼별 글꼴 수가 다르다. [글자 설정](https://www.instapaper.com/docs/read/text-settings) | 출판물 같은 인상은 장식보다 안정적인 본문 조판과 서식 조절에서 만든다. Korean/English 혼용은 따로 검수한다. | 영문 서체를 그대로 한글 기본값으로 채택하거나 모든 문단에 양끝 정렬을 강제하지 않는다. |
| Matter | 현재 공식 사이트는 iPhone·iPad·web 제품으로 소개한다. 길게 누르고 드래그하는 강조, 큐 정렬·필터, 태그와 오프라인 검색을 설명한다. [제품 소개](https://www.getmatter.com/) | 짧은 목록→본문→기록으로 이어지는 흐름과 읽으면서 기록하는 동작의 적은 단계를 참고한다. | iOS 화면을 Android의 실제 동작으로 간주하지 않는다. 오디오·뉴스레터·소셜 기능까지 범위를 늘리지 않는다. |

## Readwise Reader: 장문 읽기의 도구 밀도

공식 문서는 표준 읽기와 장문 읽기를 분리한다. EPUB에 장문 모드를 기본 적용하고 다른 문서 유형에서도 선택할 수 있다. 모바일 테마는 본문 배경·글자·강조색을 함께 다루며 밝음·어두움에 대응한다. 사용자가 외형을 조정하는 방식은 보존하면서 읽기 면을 단순하게 만드는 선례다. [외형 도움말](https://docs.readwise.io/reader/docs/faqs/appearance)

자료 분류에는 문서 태그와 강조 태그를 따로 사용하고 저장한 조건을 이름 붙인 보기로 만든다. 이는 ‘수첩’에 해당하는 사용자의 주제별 모음을 설계할 때 근거가 되지만, 필터 쿼리 작성 화면을 mykeep의 기본 경험으로 도입할 이유는 없다. [자료 정리 도움말](https://docs.readwise.io/reader/docs/organizing-content)

강조 자동 저장은 선택 사항이며 복사 목적의 선택과 충돌할 수 있음을 문서가 설명한다. 문서 메모와 문장 강조는 다른 개념이고 강조 위치를 정확히 맞추지 못한 경우에도 기록을 Notebook에서 남긴다. mykeep이 향후 발췌를 추가한다면 번역 전후 위치 연결 실패를 숨기지 않는 모델이 필요하다. 현재 mykeep의 일반 메모를 이미 문장 하이라이트처럼 소개해서는 안 된다. [강조·태그·메모](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes)

Android·iOS·web과 오프라인 사용은 공식 제품 페이지에서 확인한다. 사용자가 보는 실제 Android 버전의 렌더링 품질은 별도다. [플랫폼 안내](https://readwise.io/read)

공식 시각 자료:

- [표준 읽기와 장문 읽기 비교 GIF](https://docs.readwise.io/images/reading-view_standard-vs-long-form.gif)
- [밝은 읽기 테마](https://docs.readwise.io/images/reader-appearance_themes-light.png)
- [어두운 읽기 테마](https://docs.readwise.io/images/reader-appearance_themes-dark.png)
- [장문 읽기의 Aa 위치](https://docs.readwise.io/images/reader-appearance_long-form-aa-icon.png)

## Instapaper: 플랫폼별 사실을 분리해야 하는 사례

2026-07-28 발표의 새 목록 서체·Condensed View·썸네일 조절·Liquid Glass는 **iOS 10 개편** 항목이다. 같은 발표의 Android 항목은 AI 음성이다. 따라서 이 화면을 Android 리더의 현행 모습이라고 소개하지 않는다. 목록의 밀도와 서체를 독립적으로 조절한다는 원리는 참고할 수 있다. [공식 발표](https://blog.instapaper.com/2026/07/28/instapaper-10/)

Android 5.0의 2024-04-02 발표는 기본 본문 크기·행간을 늘리고 폰과 태블릿에 다르게 조정했다고 설명한다. 페이지 애니메이션을 끄는 설정도 명시한다. 반면 현재 Text Settings 도움말은 좌우 페이지 넘김에 iOS 표기를 붙인다. **Android의 현행 페이지 방식은 이 자료만으로 단정하지 않는다.** [Android 5.0 발표](https://blog.instapaper.com/post/746654374752878592/instapaper-android-50-article-list-redesign)

Android 6.1의 2025-01-16 발표는 글별 하이라이트·메모 모아보기, 해당 본문 위치로 이동, 텍스트·Markdown·HTML 내보내기를 확인해 준다. ‘수첩에서 발췌를 훑고 원문 맥락으로 돌아간다’는 흐름의 근거다. [Android 6.1 발표](https://blog.instapaper.com/post/772844182708568064/instapaper-android-61-view-notes-multiselect)

공식 시각 자료:

- [Instapaper 10 iOS 화면](https://blog.instapaper.com/img/ios-10.png) — iOS 비교 자료
- [웹 3열 화면](https://blog.instapaper.com/img/website-3-column.png) — 폰의 1열 조판 근거로 사용하지 않음

## Matter: 글 중심 화면과 기록의 연결

개발자 App Store 설명은 서체·테마 조정, 오프라인 기본 읽기, 태그·전체 검색을 안내한다. 강조·메모와 다른 노트 앱 연계도 있지만 기능별 상품 경계가 있으므로 모두 무료 기능으로 소개하지 않는다. 이 조사에서는 가격·구독 도입을 제안하지 않는다. [개발자 App Store 설명](https://apps.apple.com/us/app/matter-reading-app/id1501592184)

공식 사이트에서 제공한 시각 자료:

- [밝은 보관함 이미지](https://www.getmatter.com/_next/image?q=75&url=%2Fimages%2Fhero-home.png&w=3840)
- [어두운 본문 이미지](https://www.getmatter.com/_next/image?q=75&url=%2Fimages%2Fhero-article.png&w=3840)

사이트는 위 이미지를 각각 밝은 앱 화면·어두운 앱 화면으로 소개한다. 원본은 `/_next/image`를 거쳐 제공되며 실제 이미지 비율·크기는 부모의 시각 검토에서 확인한다. 네이티브 Android 제공을 확인한 근거는 없으므로 **iOS/web의 시각·흐름 벤치마크**로 한정한다.

## 제안 우선순위 — 조사자의 해석

1. **바로 설계할 것:** 보관함은 종이 수첩의 목차처럼 제목·출처·내 메모를 정렬하고, 리더는 제목→짧은 출처 정보→본문의 순서로 집중시킨다. 번역 요청·진단이 본문 첫 화면 대부분을 차지하지 않게 한다.
2. **보존할 것:** 사용자의 폰트·크기·줄 간격, 코드 고정폭, 원문/번역 선택, 링크만 목록, 복사·내보내기·삭제 접근. 서식 선택을 적게 보여도 기존 값을 버리지 않는다.
3. **별도 기능 단계:** 본문 발췌·문장 주석·주제별 수첩. 기존 메모와 다른 데이터 모델, 원문/번역 연결·동기화·내보내기 설계가 필요하다.
4. **후순위:** 가로 페이지 넘김과 종이 넘김 애니메이션. 먼저 세로 스크롤 안정성·긴 코드·링크 탭·텍스트 선택·시스템 뒤로가기·큰 글자 상태를 검증한다.

성공 검수는 ‘종이처럼 보인다’에 그치지 않는다. 한국어/영어/혼합 본문에서 제목·문단·인용·목록·코드의 위계, 320/360dp와 큰 글자에서 읽기 면, 도구 재호출과 읽던 위치 복원, 원문/번역 이동 후 문맥 보존을 실제 Android에서 확인해야 한다. 이번 조사에는 앱 변경·APK 빌드·실계정 테스트가 없다.
