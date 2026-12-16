# 변경 기록

## 2026-12-17 — Xcode Cloud의 Node 준비 및 오류 로그

- Verify와 같은 Node.js 22를 사용한다. 적합한 런타임이 없으면 Homebrew의 `node@22`를 설치하고 수식의 전용 `bin` 경로에서 실행한다. post-clone 로그에 설치, 코어 빌드, 웹 자산 복사, CocoaPods 명령의 단계명과 실패 코드를 표시한다.

## 2026-12-16 — 회사 저장 시 개인 노트를 먼저 저장

- iPhone에서 `회사 저장`을 누르면 연결된 개인 보관함에 메모를 먼저 저장하고, 같은 노트를 iOS 파일 저장 화면에서 회사에 한 건씩 내보낸다. 회사 파일 저장을 취소하거나 회사 쓰기가 실패해도 개인 메모는 남고, 기존 메모에서 다시 시도할 수 있다.
- 최근 메모에서 `회사 저장됨`을 표시한다. 기존 회사 저장 이력 탭을 유지하고, 새 항목에는 제목·파일명·저장 시각과 개인 노트 연결만 기록한다. 새 항목에서는 개인 노트의 현재 본문을 열며, 이전 버전의 파일·본문·메일 이력도 계속 읽을 수 있다.
- 서버 빌드·타입 검사·테스트와 `ios:sync`를 통과했다. 모의 iPhone에서 저장 순서·취소·재시도, 개인 및 회사 쓰기 오류, 재실행 후 표시와 이력에서 개인 노트 열기를 확인했다. 원격 Verify·TestFlight·실기기는 미확인이다.

## 2026-12-09 — 회사 저장 이력에서 제목과 본문 읽기

- iPhone 회사 저장 성공 후 기기에 제목과 내보낸 Markdown을 기록한다. `문서 → 회사 저장 이력`에서 제목을 누르면 저장 당시 본문을 열 수 있다. 파일 제공자가 `file`을 반환하면 내보낼 때 만든 이름을 사용하며, 시각과 파일명만 남아 있는 기존 이력에는 본문 확인 안내를 표시한다.
- 서버 빌드·타입 검사·테스트와 `ios:sync`를 통과했다. 모의 iPhone에서 제목, 본문 열기, 재실행 후 복원, 저장 취소와 이력 쓰기 오류를 확인했다. TestFlight 및 실기기 검증은 남았다.

## 2026-12-09 — 회사 저장 오늘 탭 카드 형식

- iPhone 회사 저장 파일명에 제목의 한글·공백을 보존하고 금지 문자를 정리한다. 같은 제목을 연달아 저장할 때 충돌을 줄이기 위해 제목 뒤에 밀리초까지 포함한 저장 시각을 붙인다. 회사 Vault의 `01_Daily`에 저장할 Markdown은 파일 첫 줄부터 상태 머리말을 쓰며, 기본값은 `새로 들어옴`이다. 본문에 붙여 넣은 카드 머리말에서 상태·상대·기한을 반영한다.
- 서버 빌드·타입 검사·테스트 및 `ios:sync`를 통과했다. 모의 iPhone에서 신규·기존 메모 내보내기, 입력 오류 안내, 취소와 저장 이력을 확인했다. 원격 Verify·TestFlight 및 회사 Vault의 오늘 탭 확인은 남았다.

## 2026-12-05 — 최근 메모 스와이프 삭제 디자인 개선

- 최근 메모 목록을 카드형으로 정리했다. 왼쪽 스와이프 시 제목의 위치를 유지하고 오른쪽에 휴지통 아이콘과 삭제 버튼을 표시한다.
- 한 번에 한 행의 삭제 버튼을 열고, 오른쪽 스와이프나 세로 스크롤로 닫는다. 삭제 알림에 메모 이름과 실행 취소 버튼을 표시한다.

## 2026-12-04 — 최근 메모 읽기와 스와이프 삭제

- `문서 → 최근 메모`에서 메모를 누르면 본문이 읽기 화면에서 열린다. `편집`을 눌러 수정한 뒤 저장하면 읽기 화면으로 돌아온다.
- 최근 메모와 검색 결과에서 행을 왼쪽으로 밀면 `삭제`가 표시된다. 삭제 후 5초간 실행 취소할 수 있다.

## 2026-12-04 — 문서 탭의 메뉴 줄바꿈 수정

- 좁은 iPhone 화면에서도 `최근 메모`, `위클리·문서`, `회사 저장 이력` 메뉴 이름을 한 줄에 표시한다.

## 2026-12-04 — 개인 저장과 회사 파일 저장 버튼 분리

- 새 메모의 하단 `저장`과 기존 메모의 `저장`을 개인 저장으로 쓰고, 메모 화면 오른쪽 위 `회사 저장`으로 iOS 파일 저장 화면을 연다. 토글과 회사 메일 발송 경로를 제거했다.
- 키보드가 열린 상태에서 첫 터치가 개인 저장과 회사 내보내기를 시작하도록 변경했다. iOS 파일 저장이 완료된 건은 `문서 → 회사 저장 이력`에서 확인할 수 있다.

## 2026-12-02 — 회사 메일, 최근 메모, Watch 입력 중 측위

- 회사 메일을 연결하면 iPhone에서 `회사 → 저장`으로 지정한 주소에 제목·본문과 `.md` 첨부를 보낸다. 발송 전에 기기에 이력을 남기고 접수 여부가 불확실한 건은 같은 요청 ID로 재시도할 수 있다. 운영 메일 연결과 실제 수신은 미검증이다.
- 문서 탭에 최근 메모와 회사 메일 발송 이력을 추가했다. 새 개인 메모를 저장하면 최근 목록으로 이동하고 기존 Weekly·문서는 같은 탭에서 열 수 있다.
- Watch 앱 마이크 및 컴플리케이션은 입력창을 열 때 측위를 시작한다. 저장 때 최근 유효 좌표가 있으면 첨부하고 곧바로 기록한다. Watch 앱의 첫 실행, 받아쓰기 중 위치 갱신, 취소는 실기기 확인이 필요하다.

## 2026-12-02 — 회사 파일 저장과 메모 취소

- 실기기에서 회사 OneDrive가 폴더 선택 화면에 비활성으로 표시됐다. 회사 폴더 연결이 없으면 건별 iOS 파일 저장 화면을 직접 열고, 폴더 연결은 설정에서 진행한다.
- 키보드가 열린 상태에서도 새 메모 취소와 기존 메모 닫기를 첫 터치에 처리한다. 서버 검사와 모의 브라우저에서 확인했다. 수정 빌드에서 회사 계정의 파일 저장 및 아이폰 취소 동작은 실기기 미검증이다.

## 2026-12-02 — iPhone 메모 회사 OneDrive 내보내기

- 메모의 위치 정보 옆에 저장 목적지 `개인 | 회사`를 추가했다. 개인은 기존 보관함을 사용한다. 회사는 선택한 메모의 제목과 본문을 Markdown 파일 한 개로 저장하며 동명 파일이 있으면 마크다운 파일명에 번호를 붙인다.
- 사용자 피드백을 반영해 새 메모 하단의 취소·위치·토글·저장을 한 줄로 배치하고 `저장` 문구를 통일했다. 모의 320px·390px 화면에서 개인과 회사를 오갈 때 같은 위치를 유지하는지 확인했다.
- 기존 메모를 내보내면 회사에 사본을 만든다. 문서 탭의 `메모` 목록에서 위치 없는 Watch 메모도 열 수 있다. 회사 폴더는 설정에서 변경할 수 있으며 폴더 선택·쓰기가 진행되지 않으면 iOS 파일 저장 화면으로 건별 내보내기가 가능하다.
- 서버 빌드·타입 검사·테스트·`ios:sync`와 모의 브라우저 저장 흐름을 확인했다. Apple 빌드·TestFlight 및 회사 OneDrive의 실제 폴더 쓰기, 재시작 후 권한, 회사 PC 동기화는 미검증이다.

## 2026-11-09 — Watch 기록 완료 표시 통일

- 컴플리케이션에서 바로 입력한 메모도 앱의 마이크 입력과 같은 `기록됨` 표시를 사용한다. 사용자가 기존 버전에서 컴플리케이션 탭 후 입력창이 바로 열리는 것을 실기기로 확인했다. 변경된 완료 표시는 실기기 미검증이다.

## 2026-11-08 — Watch 컴플리케이션 입력창 직접 열기

- 컴플리케이션에서 워치 시스템 텍스트 입력창을 직접 표시하고 입력한 메모를 기존 워치 저장 경로로 기록한다. 앱 활성화 및 컨트롤러 준비를 기다리며 취소·빈 입력은 저장하지 않는다. 실기기 동작은 미검증이다.
- [PR #13](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/13)을 main `f72df3f57ea3bcddeac0534b6f123a0422d84f44`에 머지했다. 서버 검사 및 [Verify](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42489896330)의 웹 검사·iPhone/Watch 빌드·Watch 단위 테스트 통과. Xcode Cloud pending이며 TestFlight·실기기 미확인이다.

## 2026-11-08 — Watch 컴플리케이션 기록 표시

- 워치 컴플리케이션의 마이크 옆에 `기록`을 표시한다. 각 슬롯의 실제 표시·터치 영역은 실기기 미검증이다.
- 사용자가 직전 입력창 자동 표시 시도가 기존과 같다고 보고했다. 설치 빌드와 원인은 미확인이다.
- [PR #12](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/12)를 main `d4713906f4d42e0bb57f85c70ce356b4d5a77724`에 머지했다. 서버 검사 및 [Verify](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42487565264)의 웹 검사, iPhone·Watch 빌드와 Watch 단위 테스트가 통과했다. Xcode Cloud pending이며 TestFlight·실기기는 미확인이다.

## 2026-11-08 — Watch 단축어 완료 문구 제거

- `거기서 기록` 단축어에서 기록 완료·중복 안내 문구를 제거했다. Apple 빌드와 워치의 실제 완료 표시 및 저장은 미검증이다.
- 거기서 컴플리케이션에서 앱을 열 때 같은 기록 App Intent의 입력 요청을 시도한다. 오류·취소 시 기존 기록 화면을 사용할 수 있다. 입력 자동 표시와 저장은 실기기 검증이 필요하다.
- [PR #11](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/11)을 main `4679d9cc4447ddc9a9601bd542af4fb875f1b21b`에 머지했다. 서버 검사 및 [Verify](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42484722488)의 원격 웹 검사, iPhone·Watch 빌드와 Watch 단위 테스트가 통과했다. 이전 실행은 시뮬레이터 연결 시간 초과 후 중단했다. Xcode Cloud pending, TestFlight·실기기 미확인이다.

## 2026-11-08 — Watch 컴플리케이션 마이크 아이콘

- 워치 페이스의 한 줄·모서리·직사각형 컴플리케이션에서 표시 문구를 제거했다. 선택 목록의 이름과 VoiceOver 레이블은 ‘거기서 기록’이며, 탭하면 기록 화면을 여는 기존 URL을 사용한다.
- 서버 검증과 [PR Verify](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42475078579)의 iPhone·Watch 빌드 및 Watch 단위 테스트 통과. [PR #10](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/10)을 main `1d1806e8f6ac9d0c451b58c25ca965727d8a77b4`에 squash 머지했다. Xcode Cloud는 pending이며 TestFlight와 실기기는 미확인이다.

## 2026-11-08 — Weekly 별표 main 반영

- [PR #9](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/9)을 main `7b85911159d61c6ec41363b09b4bfced7e1ec9ff`에 squash 머지했다. [Verify](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42453221368)의 웹 검증·iPhone 및 Watch 빌드·Watch 단위 테스트 통과. 새 Cloud 빌드는 pending이며 TestFlight·실기기는 미확인이다.

## 2026-11-08 — Weekly 주제 별표

- Weekly 문서의 주제 제목에서 ⭐를 추가·해제하고 원본 Markdown에 저장한다. iOS 파일 조정 및 저장 전 본문 비교, 웹 쓰기 권한 및 본문 비교를 추가했다. 다른 기기와의 iCloud 동시 쓰기가 완전히 원자적이라고 보장하지 않는다.
- 서버 전체 빌드·타입 검사·테스트 및 `ios:sync` 통과. Apple 빌드와 실기기 iCloud·자동화 연동은 미검증이다.

## 2026-11-07 — 문서·Watch 변경 main 반영

- [PR #8](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/8)을 main `c2c7cc99f6c66ce4181c965a17b5de368667a27f`에 squash 머지했다. [Verify](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42373896403)의 웹 검증·iPhone 및 Watch 빌드·Watch 단위 테스트 전체 성공. 새 Cloud 빌드는 pending이며 TestFlight와 실기기는 미확인이다.

## 2026-11-07 — Watch 자동 입력 화면 제거

- 원치 않는 메모 입력 팝업에 대한 피드백으로 컴플리케이션의 자동 입력 시트와 포커스를 제거했다. 컴플리케이션은 기존 마이크 버튼 화면을 열고 입력은 버튼으로 시작한다. Apple 빌드와 실기기는 미검증이다.

## 2026-11-07 — 문서 스와이프 뒤로가기

- 문서 상세에서 왼쪽 가장자리의 오른쪽 스와이프로 목록에 돌아가는 제스처를 추가했다. 짧은 이동, 세로 스크롤, 다중 터치는 제외한다. 서버 빌드·타입 검사·테스트와 `ios:sync` 통과, 실기기는 미검증이다.
- PR #7의 Verify는 이후 Watch 단위 테스트까지 전체 성공했고 해당 main 커밋의 Xcode Cloud 상태도 success로 확인했다. TestFlight 설치 가능 여부는 미확인이다.

## 2026-11-07 — 문서 화면 변경 main 반영

- [PR #7](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/7)을 main `1ef84ea22344bf81289f268a2e409ee31e680acc`에 squash 머지했다. [Verify](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42356494923)의 웹 검증과 iPhone·Watch 빌드는 성공했고 Watch 테스트는 진행 중이다. 새 Cloud 빌드는 pending이며 TestFlight·실기기는 미확인이다.

## 2026-11-07 — 문서 목록과 Markdown 표시

- 문서 목록을 둥근 버튼 대신 구분선으로 정리하고 본문에 Markdown·GFM 렌더링을 적용했다. frontmatter는 계속 숨기고 HTML은 실행하지 않는다. 위키링크와 로컬 첨부는 지원하지 않는다.
- 서버 전체 빌드·타입 검사·테스트와 `ios:sync` 통과. 원격 CI 및 iPhone 실기기 검증은 아직 하지 않았다.

## 2026-11-07 — 문서·Watch 변경 검증 및 main 반영

- 최초 원격 검증이 `iOS-27-1-iPhone19` 형태의 새 런타임 식별자를 숫자로 변환하다 실패해 시뮬레이터 선택 코드를 수정했다. [Verify 42353035525](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42353035525)에서 웹 검증·iPhone/Watch 빌드·Watch 단위 테스트 통과.
- 사용자 요청에 따라 [PR #6](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/6)을 squash 머지했다. main `3eec4af32b0be4a5b76627d876a61f920afd052c`. Cloud 빌드 `1af3e237-d85a-4c39-9f10-591a27f6b62c` pending으로 자동 실행을 확인했다. 최종 결과와 TestFlight 설치 가능 여부는 미확인이다. 공개 저장소는 그대로 유지했으며 추후 비공개 전환은 별도 작업이다.

## 2026-11-07 — Watch 입력 화면 바로 열기 시도

- 기존 거기서 컴플리케이션 URL을 받으면 별도 입력 시트를 열고 텍스트 필드에 자동 포커스를 요청한다. 입력 완료 시 기존 WatchStore 저장·전송 경로를 사용한다. 앱 내 수동 기록 버튼은 유지한다.
- Apple 플랫폼 문서상 포커스 요청은 가능하지만 받아쓰기가 즉시 시작된다고 보장할 근거는 없다. Apple 컴파일, Watch 화면·받아쓰기·저장·취소·전송은 미검증이다.

## 2026-11-07 — 문서 폴더와 Watch 입력 검토

- 두 번째 탭을 읽기 전용 문서 폴더로 바꿨다. 저장 보관함과 독립적으로 폴더를 선택하고 하위 Markdown 문서를 읽으며 iOS는 별도 북마크를 복원한다. 원본은 수정하지 않고 frontmatter를 숨긴 Markdown 원문을 표시한다. 실패한 문서 수와 폴더 오류를 표시한다.
- Watch의 기존 컴플리케이션·TextFieldLink·App Intent 및 Apple의 WidgetKit 입력 제한과 단축어 실행 경로를 검토했다. 바로 받아쓰기의 실기기 동작은 검증하지 못해 Watch 코드는 변경하지 않았다.
- 서버 전체 빌드·타입 검사·테스트 및 iOS 자산 동기화 통과. Apple 컴파일·원격 CI·TestFlight·실기기 검증은 미실시.

## 2026-11-01 — 즐겨찾기 보관함 저장

- 즐겨찾기가 앱 내부 `localStorage`에만 저장되어 재설치 시 사라지는 원인을 확인하고, 연결한 보관함 루트의 `geogiseo-places.json`에 저장하도록 수정했다. 기존 앱 데이터는 파일이 없을 때만 이관하고 같은 폴더를 다시 연결하면 파일에서 복원한다. 폴더 미연결 시 앱 내부 저장은 유지한다.
- 웹/Swift VaultAccess에 즐겨찾기 전용 읽기·쓰기를 추가했다. Swift는 고정 파일명·보안 스코프·파일 조정·원자적 쓰기·용량 제한·심볼릭 링크 제한을 적용한다. 기존 Markdown 노트 경로 정책은 유지한다.
- 파일이 있는 보관함은 파일 내용을 우선한다. 빈 목록 삭제 상태도 복원하며, 읽기/파싱 실패를 파일 없음으로 취급하지 않는다. 저장 중 중복 편집을 막고 실패하면 오류를 표시한다. 즐겨찾기 복원이 끝난 뒤 Watch 장소 목록과 대기 메모를 처리한다.
- 서버 전체 TS 빌드·타입 검사·테스트 통과. 웹 테스트는 기존 7개에 복원·이관·삭제·손상/권한/쓰기 실패 등을 검사하는 22개를 추가해 29개 통과했다. 최종 소스의 `ios:sync`와 커스텀 플러그인 3개 등록도 확인했다. 아래 원격 검증·머지 결과까지 확인했으며 실기기 재설치·TestFlight 설치 가능 여부는 미확인이다.

- [PR #5](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/5), 검증 head `e95aef7b86318a77b6caac66c7a926565811a73c`. [Verify run 41254904251](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/41254904251) 성공: TS 테스트 69개, Xcode 27.1의 iPhone 빌드(Watch 포함), Watch 단위 테스트 4개 통과. 최초 Watch 시뮬레이터 실행 오류(`Application has termination assertions`)는 코드 변경 없이 실패 작업을 재시도해 통과했다. 로그는 Git 제외 `.local/verification-favorites-20261101/`에 보관한다.
- 사용자 “진행해” 승인으로 검증 head를 지정해 PR #5를 main에 squash 머지했다. 머지 커밋 `816649da172dc24da5b1e2dfb2ce0f51de5aaf18`, 원격 PR merged/closed·서버 main fast-forward·검증 head와 파일 트리 동일 확인. 새 커밋의 Cloud 상태 pending 및 빌드 `2664be47-8ec2-4577-a869-b81798084448` 연결로 자동 실행 시작을 확인했다. 최종 빌드·TestFlight 설치 가능 여부는 미확인이다. 결과 문서만을 위해 main을 추가 push하지 않는다.
- GitHub Actions 후속 확인: 최신 Verify attempt 2와 [main 웹 배포 41255757859](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/41255757859)의 build/deploy 모두 성공했다. 오류 제보에 따라 attempt 1의 실패 이력과 최종 결과를 구분해 재확인했으며, 새 실패는 확인되지 않아 코드 변경이나 재실행 없이 결과만 로컬에 기록했다.

## 2026-11-01 — 서버 원격 개발 환경

- D+Day iOS를 참고해 `/home/isidol11/projects/geogiseo-ios`에 SSH 체크아웃을 만들고 저장소별 SSH·Git 작성자 설정을 적용했다.
- 프로젝트 내부 도구·캐시로 pnpm 10.33.0을 실행하는 `scripts/pnpm.sh`를 추가했다. 잠금 파일을 유지해 의존성을 설치한다.
- PR/수동 `Verify`에 전체 TS 검증, Xcode 27 iPhone 빌드·Watch 단위 테스트를 구성했다. 기존 Pages·Cloud 배포 연결·앱 식별자는 유지했다.
- 기존 `docs/XCODE_MACBOOK.md` 인수인계를 루트 `AI_CONTEXT.md`로 통합하고 `AGENTS.md`와 현재 서버·Mac 안내를 추가했다. 오래된 임시 브랜치·`apps/web` 경로·네이티브 프로젝트 신규 생성 설명은 현재 절차로 교체했다.
- 시작 main `3988990`의 Cloud 상태 success 확인. TestFlight 설치·실기기 검증과 구분한다.
- 서버 검증: 잠금 파일 의존성 설치·전체 TS 빌드·타입 검사·테스트 통과. `ios:sync` 후 로컬 Swift 플러그인 3개 등록, YAML·내장 Python·plist·스킴·문서 링크·diff 검사 통과.
- [PR #4](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/4)의 코드 `4a9ce78`는 [Verify run 41252896587](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/41252896587)에서 전체 성공했다. TS 테스트 47개(core 27·web 7·MCP 13), Xcode 27.1·iOS 27.1 iPhone Duo 빌드(Watch 포함), watchOS 27.0 Apple Watch Ultra 4의 Swift Testing 4개 통과. 결과 로그는 Git 제외 `.local/verification-20261101/`에 보관했다. 이후 검증 결과만 기록한 문서 커밋은 소스·워크플로를 바꾸지 않아 CI를 반복하지 않는다.
- main 머지 시도는 자동 승인 검토가 거절했다. 사유는 기본 브랜치 반영이 기존 Pages·Xcode Cloud 배포를 시작할 수 있어 명시적 머지 승인이 필요하다는 것이다. main은 `3988990` 그대로이며 PR은 검증 완료·open 상태로 보존한다. 새 배포는 실행하지 않았다.
- 이후 사용자 “응 해봐” 승인으로 위 거절이 해소됐다. 최신 head `4c4023e`를 지정해 PR #4를 main에 머지했다. 머지 커밋 `b79f8235feae4ebe5c14d665c4444a8820e93dc3`, 원격 PR merged/closed·서버 main fast-forward 확인. 검증한 `4a9ce78`과 앱·빌드 설정·워크플로는 동일하며 문서 2개만 다르다. 새 커밋의 `GEOgiseo | GEOgiseo` pending·Cloud 빌드 `d6e66d2a-e7a5-4970-9446-fd65aa7fe601` 연결로 자동 실행 시작을 확인했다. 최종 빌드·TestFlight 설치 가능 여부는 아직 미확인이다. 머지 결과 문서는 추가 main push 없이 서버 로컬에 기록한다.
