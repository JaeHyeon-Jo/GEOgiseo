# GEOgiseo — AI 작업 맥락

최종 갱신: 2026-12-31. 작업 전에 읽고 의미 있는 작업 후 갱신한다. 과거 변경 경위는 `CHANGELOG.md`에 기록한다.

## 프로젝트 목적

위치 메모와 폴더별 할 일 카드를 마크다운 파일로 저장하는 로컬 우선 앱. React·Capacitor iPhone 앱, SwiftUI Apple Watch 앱·컴플리케이션, 웹 미리보기와 로컬 Vault용 MCP 서버를 포함한다. 상세 설계는 `docs/DESIGN.md`이며 초기 계획과 현재 구현을 구분한다.

## 주요 구조

| 위치 | 역할 |
|---|---|
| `packages/core` | 노트 파싱·직렬화, 좌표, 근접 인덱스 |
| `packages/core/src/task.ts` | 할 일 카드 속성 파싱·부분 수정·동기화 기준값 검증 |
| `packages/core/src/task-recurrence.ts`, `GEOgiseoApps/web/src/TaskRepeatEditor.tsx` | 반복 일정 계산·수행 기록·편집 |
| `GEOgiseoApps/web/src/TaskTab.tsx`, `task-folder.ts`, `task-reminders.ts` | 할 일 전용 폴더·카드 편집·미리 알림 동기화 |
| `GEOgiseoApps/web/ios/App/TaskRemindersPlugin.swift` | iPhone EventKit 권한·선택한 개인 목록·연결 항목 조회와 저장 |
| `packages/mcp-server` | 로컬 마크다운 Vault용 MCP 서버 |
| `GEOgiseoApps/web/src` | React 화면, 노트 편집, Vault·위치·네이티브 지도·Watch 연결 |
| `GEOgiseoApps/web/src/places.ts` | 즐겨찾기 JSON 검증·기존 앱 데이터 이관·보관함 저장/복원 |
| `GEOgiseoApps/web/src/company-export.ts` | iPhone에서 내보낼 Markdown 파일과 제목 생성 |
| `GEOgiseoApps/web/src/company-history.ts` | 기기 내 회사 저장 이력, 개인 노트 연결, 이전 이력 읽기 |
| `GEOgiseoApps/web/src/company-mail.ts` | 이전 앱 버전의 메일 이력 읽기 |
| `services/company-mail` | 이전 앱 버전이 사용하던 독립 Node 발송 서비스 소스 |
| `GEOgiseoApps/web/ios/App/App` | iPhone 앱, WatchSessionManager·WatchBridgePlugin |
| `GEOgiseoApps/web/ios/App/*Plugin.swift` | VaultAccess·NativeMap 네이티브 플러그인 |
| `GEOgiseoApps/web/ios/App/GeoWatch Watch App` | Watch 메모·위치·단축어 |
| `GEOgiseoApps/web/ios/App/GeoWatchComplication` | Watch 위젯·컴플리케이션 |
| `GEOgiseoApps/web/ios/App/App.xcworkspace` | CocoaPods를 포함한 Xcode 작업 공간 |
| `GEOgiseoApps/web/ios/App/ci_scripts` | 기존 Xcode Cloud 의존성 준비·배포 진단 |
| `GEOgiseoApps/web/scripts/patch-ios-plugins.mjs` | Capacitor 복사 후 Swift 플러그인 등록 복원 |
| `.github/workflows/verify.yml` | PR/수동 TS 검증 → iPhone 빌드·Watch 단위 테스트 |
| `.github/workflows/deploy.yml` | 기존 main 변경/수동 GitHub Pages 배포 |
| `scripts/pnpm.sh` | 서버의 프로젝트 내부 Corepack·pnpm 도우미 |

## 실행·검증

- 서버: `/home/isidol11/projects/geogiseo-ios`, 원격: `git@github.com:JaeHyeon-Jo/GEOgiseo.git`, 기본 브랜치: `main`.
- Node 22 이상·pnpm 10.33.0. 서버는 Node 24.22.1이며 `bash scripts/pnpm.sh`로 지정 버전을 쓴다.
- 설치: `bash scripts/pnpm.sh install --frozen-lockfile --store-dir .local/pnpm-store`.
- 검증 순서: `bash scripts/pnpm.sh -r build`, `bash scripts/pnpm.sh -r typecheck`, `bash scripts/pnpm.sh -r test`.
- 웹 개발: 코어 빌드 후 `bash scripts/pnpm.sh --filter @geogiseo/web dev --host 127.0.0.1`. 원격 접속은 SSH 터널.
- Apple 검증은 Xcode 27·iOS·watchOS SDK 필요. iPhone 최소 iOS 15.0, Watch 최소 watchOS 26.5. 공유 스킴: `GEOgiseo`, `GeoWatch Watch App`.
- 기존 Watch 단위 테스트 4개, UI 테스트는 별도. iPhone 테스트 타깃은 없다. Verify는 iPhone 빌드·Watch 단위 테스트를 실행한다.
- 상세 절차: `docs/REMOTE_DEVELOPMENT.md`.

## 중요한 결정

1. 기존 네이티브 프로젝트를 유지한다. 플랫폼 재생성·앱 식별자·서명 팀 변경 없이 기존 Xcode Cloud 연결을 사용한다.
2. 웹→iOS 반영은 `ios:sync`: 웹 빌드 → `cap copy ios` → Swift 플러그인 등록 복원. CocoaPods 설치는 Mac/Cloud에서 한다.
3. Pages 빌드의 `VITE_BASE=/GEOgiseo/`와 iOS의 `/`를 구분한다.
4. main 반영은 기존 Cloud 배포를 시작할 수 있다. PR Verify의 서명 없는 빌드·테스트와 구분한다.
5. 기존 인수인계 `docs/XCODE_MACBOOK.md`는 이 파일로 통합했다. 오래된 임시 브랜치·`apps/web` 경로·iOS 신규 생성 안내를 현재 실행 절차로 갱신했다.
6. 즐겨찾기는 연결한 보관함 루트의 `geogiseo-places.json`(`version: 1`, `places` 목록)을 원본으로 쓰고 기존 `localStorage` 키 `geogiseo-places`는 캐시로 유지한다. 파일이 없을 때만 앱 데이터를 이관하고 기존 파일(빈 목록 포함)이 있으면 파일을 우선한다. 읽기·파싱 오류 시 덮어쓰지 않으며 재시도 전 즐겨찾기 편집을 막는다. 보관함 미연결 상태는 앱 내부 저장만 한다. 폴더 변경 시 대상 파일을 불러오며, 대상 파일이 없으면 현재 캐시를 복사한다.
7. iPhone 메모의 `저장`은 개인 보관함에 기록한다. 오른쪽 위 `회사 저장`은 연결된 개인 보관함에 먼저 저장한 뒤 iOS 파일 저장 화면에서 같은 노트를 Markdown 한 건으로 내보낸다. 회사 저장 취소·실패 뒤 개인 노트로 돌아갈 수 있다. 키보드가 열린 상태에서는 터치 시작에 버튼을 처리하고 이어지는 클릭을 건너뛴다. Watch 수신 큐는 개인 보관함에 기록한다.
8. 개인 노트에는 연결용 `geogiseo_company_note_id`를 둔다. 회사 파일 저장이 성공하면 기기 내 IndexedDB에 파일명·저장 시각·제목·노트 ID만 기록한다. 최근 메모에 `회사 저장됨`을 표시하고, `문서 → 회사 저장 이력`에서 해당 개인 노트를 연다. 이전 앱이 남긴 저장 당시 본문·파일명·시각과 메일 이력도 읽으며, 파일명이 `file`인 기존 항목에는 이전 저장 기록과 본문 확인 안내를 표시한다.
9. 회사 파일은 한 건당 오늘 탭 카드 한 장이다. 제목이 없으면 본문의 첫 비어 있지 않은 줄에서 제목을 가져온다. 제목을 NFC로 정규화하고 금지 문자를 정리한 뒤 동명 파일 충돌을 줄이기 위해 기기의 저장 시각을 `MMDD-HHmmss-SSS` 형식으로 붙인다. 기본 머리말은 파일 첫 줄부터 `---`, `상태: 새로 들어옴`, `---`로 쓴다. 붙여 넣은 카드 머리말의 상태·상대·기한을 지원한다. iOS 파일 저장 화면에서 기존 회사 Vault의 `01_Daily`를 대상으로 선택한다.
10. Xcode Cloud post-clone은 Verify와 같은 Node.js 22를 사용한다. 적합한 `node`와 `npx`가 없으면 Homebrew `node@22`의 전용 경로를 추가한다. 준비 단계별 시작과 오류 종료 코드를 기록한다.
11. iPhone은 `checkFolder`로 접근을 확인한 후 보관함을 표시한다. 즐겨찾기 복원과 메모 목록 읽기를 분리한다. 폴더 확인과 즐겨찾기 로딩 중에는 초안을 작성할 수 있고, 전체 목록이 오기 전에도 신규 메모와 Watch 메모를 `keepBoth`로 저장한다. 저장·삭제 결과는 `NoteScan`으로 읽기 결과와 합친다.
12. iPhone 개인 보관함 한 곳의 Markdown 본문을 앱 Caches에 파일 보호를 적용해 최대 12 MiB까지 캐시한다. 실제 폴더·파일 목록과 경로를 검사하고 수정 시각·생성 시각·크기가 같으면 재사용한다. 수동 새로고침은 원본을 읽고, 위클리·문서 탭은 이 캐시를 사용하지 않는다.
13. 할 일의 정본은 개인 전용 폴더 바로 아래의 Markdown 파일이다. iPhone에서 사용자가 연결한 개인 목록 하나와 제목·기한·완료·URL을 양방향 동기화한다. 앱 시작과 복귀, 할 일 탭 진입·저장·새로고침 때 실행한다. 메모와 별도 파일 대기열을 사용하고 카드 편집 중에는 동기화를 미룬다. 백그라운드 작업과 단축어는 사용하지 않는다.
14. `task_id`와 `reminder_sync`에 파일 ID, 연결 대상, 마지막 합의 값을 보관하고 기기에도 폴더별 연결 이력을 둔다. 연결 누락·중복은 보류하며 삭제 전파는 없다. 다른 관리앱·회사 표시·반복 항목은 일반 미리 알림으로 만들지 않는다. 회사·공유 목록 여부는 사용자가 확인한다. [설정과 복구](docs/TASKS.md).

## 현재 상태

- 하단에서 독립 지도 탭을 없애고 **문서 → 지도**에 핀과 기간 필터를 배치했다. 네이티브 지도는 문서 보기 버튼과 하단 바 사이의 슬롯에서만 그린다. 반복 카드에는 다음 차례·마지막 수행과 최근 간격을 바로 표시한다. 할 일에는 보라색 리듬 카드 테마를 적용하고, 문서는 종이색 배경과 왼쪽 날짜로 묶은 기록 노트 테마를 적용했다. 모의 iPhone에서 320~430px 문서 메뉴, 지도 프레임·핀·기간 필터, 메모 열기를 확인했다. Apple 빌드와 실기기 검증은 별도다.

- 폴더 반복 카드의 다음 회차를 선택한 개인 미리 알림 목록의 한 항목으로 관리한다. 완료 날짜를 카드에 먼저 기록하고 같은 미리 알림을 다음 예정일에 재사용한다. 완료 시간과 카드 ID로 재시도 중 중복 수행을 막는다.
- **오늘 → D+Day 활동 → Todo로 이관**은 선택한 활동의 규칙·메모·태그·실제 수행일을 원본 ID와 함께 복사한다. 카드에서 명시적으로 연결할 때 동일 계정의 정확한 D+Day 표시가 있는 항목을 이동해 이어받는다. 원본 보호, 회차 불일치, 중복은 보류한다. 기기 전용 건강 데이터는 제외한다. 이관한 실데이터와 TestFlight 실기기 동작은 미확인이다.

- 새 반복 카드의 시작일·주기·수행일을 `task_repeat` 속성에 저장한다. 수행일부터 일·주·개월·년 또는 매월 지정일·말일을 계산하고, 월간 회차는 2025~2028년 내장 한국 공휴일과 주말에 따라 영업일을 조정한다. 반복 카드는 파일 전용이다. 기존 D+Day 종료·이력 이관과 반복 미리 알림 연결은 후속 단계다. 서버 전체 빌드·검사·테스트와 모의 iPhone의 두 반복 모드, 수행 기록과 그래프, 미리 알림 미전송을 확인했다.

- 웹 공유로 만든 미리 알림의 여러 줄 제목과 URL을 함께 가져온다. Markdown 속성에 제목 전체를 보존하고, 긴 한글 파일명은 NFD와 중복 접미사를 포함해 최대 255바이트가 되도록 줄인다. 서버 빌드·타입 검사·테스트·iOS 자산 복사와 모의 iPhone의 제목·URL 가져오기 및 링크 표시를 확인했다. 제보 항목이 연결 목록에 들어 있는지와 실기기의 정확한 원인은 미확인이다.

- 할 일의 오늘 화면은 D+Day의 Drive 폴더에서 `DPlusDay.sync.json`을 읽거나 내보낸 JSON을 열어 예정 활동과 실제 수행 간격을 보여 준다. Drive는 예정일을 제공하며, 예정일이 없는 예전 기록으로 새 회차를 계산하지 않는다. 링크와 D+Day 오늘 보기를 PR #31에 묶었다. 서버 빌드·타입 검사·테스트·iOS 자산 복사·Swift 구문 확인 및 모의 iPhone의 링크 왕복·D+Day 연결·간격 표시·읽기 실패를 검증했다. 실데이터 및 실기기는 미확인이다.

- 할 일 카드의 링크와 Apple 미리 알림 URL을 양방향으로 맞춘다. Markdown의 `reminder_url`과 마지막 동기화 값을 저장한다. 새 미리 알림은 메모에 연결 ID를 남기며 기존 URL 표식도 읽는다. 서버 빌드·테스트·iOS 자산 복사와 Swift 구문 확인을 마쳤다.

- `feature/folder-task-cards`에서 1단계 개인 일반 할 일의 양방향 동기화를 구현했다. Linux 전체 빌드·타입 검사·테스트(코어 37개, 웹 68개, MCP 통과)와 `ios:sync`, Swift 두 파일의 구문 분석을 통과했다. 모의 iPhone에서 목록 선택, 지연된 앱 시작 동기화 중 메모 입력, 복귀 중복 신호와 편집 보류, 권한 오류·중지, 기존 보관함 연결과 저장을 확인했다. 이번 변경의 Apple SDK 컴파일·실기기·원격 CI·TestFlight는 미확인이다. D+Day 실데이터와 회사 저장 기능은 변경하지 않았다. 아래 main 및 배포 기록은 이전 버전 기준이다.

- `investigate/vault-startup-delay`에서 보관함 복원과 저장을 개선했다. 서버 빌드·타입 검사·테스트(웹 55개)·`ios:sync` 및 모의 iPhone에서 느린 목록과 저장, 연결 실패·재연결, 보관함 변경, 회사 저장, Watch 수신 쓰기 실패와 재시도를 확인했다. Swift 빌드·실제 iCloud 속도·TestFlight는 미확인이다.

- `dc37c9e`의 Xcode Cloud 추가 로그 화면에서 Homebrew `node` 안내 직후 post-clone이 종료된 것을 확인했다. 스크립트에서 사용할 Node 버전과 경로를 지정하고, 설치·코어·웹 자산·CocoaPods 단계별 실패를 로그에 표시한다. 기존 실행에서 종료 코드 1을 반환한 세부 명령은 미확인이다.
- `feature/personal-first-company-save`에서 개인 보관함 저장과 회사 파일 한 건 내보내기를 연결했다. 서버 빌드·타입 검사·테스트 및 `ios:sync`를 통과했다. 모의 iPhone에서 개인 저장 완료 후 파일 화면 열기, 키보드 첫 터치, 취소·재시도, 양쪽 쓰기 오류, 기존 메모 수정 후 내보내기, 재실행 후 표시와 원본 연결, 이전 이력, 보관함 미연결 및 이력 쓰기 오류를 확인했다. 원격 Verify·TestFlight·실기기는 미확인이다.

- `fix/company-save-history-reader`에서 iOS 파일 저장 후 `file`로 표시되던 이력의 제목과 본문 읽기를 수정했다. 시스템 응답에 Markdown 파일명이 없으면 내보낼 때 만든 파일명을 사용한다. 서버 빌드·타입 검사·테스트와 `ios:sync`를 통과했고, 모의 iPhone에서 같은 제목의 별도 이력, 취소, 저장 오류, 재실행 후 본문, 이전 파일·메일 이력을 확인했다. 원격 Verify·TestFlight·실기기는 미확인이다.
- `fix/company-export-today-card`에서 iPhone 회사 저장 파일을 오늘 탭 카드 형식으로 변경했다. 서버 전체 빌드·타입 검사·테스트 및 `ios:sync`를 통과했다. 모의 iPhone에서 신규·기존 메모 내보내기, 첫 터치, 입력 오류, 취소, 회사 저장 이력, 개인 저장을 확인했다. 원격 Verify·TestFlight·실기기 OneDrive와 오늘 탭 인식은 미확인이다.
- `fix/company-export-ascii-filenames`에서 토글과 메일 발송·설정 화면을 제거하고 두 저장 버튼을 연결했다. 회사 내보내기의 파일명 정규화, 본문 보존, 워크스페이스 테스트와 `ios:sync`를 확인했다. 모의 iOS 브라우저에서 키보드가 열린 새 메모·기존 메모의 첫 터치, 회사 파일 한 건 전달, 취소 후 본문 보존, 저장 이력과 320·390px 헤더 위치를 확인했다. TestFlight와 회사 PC의 실제 파일 열기는 미검증이다.
- `feature/company-mail-and-recent-memos`에서 문서 탭에 `최근 메모`, `위클리·문서`, `회사 메일`을 표시한다. 새 개인 메모 저장 뒤 최근 목록을 열고, 회사 메일 요청 뒤에는 본문·수신 주소·접수 여부를 확인할 수 있는 이력으로 이동한다. 과거 파일 앱 내보내기에는 앱의 메일 이력이 없다. 운영 발신 도메인·발송 키·서버 주소 연결과 실수신은 미확인이다.
- Watch 앱 마이크·컴플리케이션은 같은 시스템 입력창을 열며 입력을 받는 동안 측위한다. 저장 시 최근 5초 내 유효한 좌표와 이미 확보한 장소 이름을 사용한다. 측위를 기다리는 화면은 제거했다. Siri 단축어는 기존 1회 측위를 사용한다. Apple 빌드 및 Watch 입력창·실기기 측위는 아직 확인하지 않았다.
- 실기기 제보에서 회사 OneDrive가 iOS 폴더 선택 화면에 비활성으로 표시됐고, 키보드가 열린 새 메모에서 취소를 두 번 눌러야 했다. `fix/ios-company-export-and-dismiss`에서는 회사 폴더를 설정에서 연결한 경우 직접 저장하고, 연결하지 않은 경우 `회사 → 저장`에서 iOS 파일 저장 화면을 바로 연다. 새 메모 취소와 기존 메모 닫기는 터치 시작에 처리한다. 서버 빌드·타입 검사·테스트·`ios:sync`와 모의 브라우저의 첫 터치, 폴더 연결 없는 저장, 저장 취소 시 본문 보존, 연결된 폴더 및 실패 후 파일 저장을 확인했다. 수정본의 Apple 원격 빌드·TestFlight·실기기 확인은 남았다.
- `feature/company-onedrive-export`에 iPhone 회사 내보내기를 구현했다. 새 메모의 하단은 취소·위치·목적지·저장 순서로 한 줄에 표시한다. 회사 선택으로 저장한 새 메모는 회사 폴더에 생성하며 기존 메모는 회사에 사본을 만든다. 문서 탭의 `메모`에서 위치 없는 Watch 메모도 열 수 있다. 회사 저장 폴더는 설정에서 변경할 수 있고, 폴더 저장을 취소하거나 실패하면 `파일 앱으로 저장`을 표시한다.
- 회사 내보내기의 서버 빌드·타입 검사·테스트와 iOS 자산 복사 및 플러그인 등록을 확인했다. 모의 iPhone 브라우저에서 위치 옆 토글, 개인 저장, Watch 큐 저장, 폴더 선택 취소, 회사 Markdown, 재시작 후 권한 재사용, 쓰기 실패 후 건별 파일 내보내기를 확인했다. iOS/Watch 원격 빌드·TestFlight·실기기 OneDrive는 미검증이다.
- 사용자가 Watch 컴플리케이션 탭으로 입력창이 바로 열리는 것을 실기기에서 확인했다. 작업 브랜치 `fix/watch-recorded-feedback`에서 컴플리케이션 입력과 앱 마이크 입력의 저장·`기록됨` 표시를 통일했다. 표시와 취소·빈 입력 동작은 새 빌드에서 실기기 확인이 필요하다.
- [PR #13](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/13)을 main `f72df3f57ea3bcddeac0534b6f123a0422d84f44`에 squash 머지했다. 컴플리케이션은 WatchKit 시스템 텍스트 입력창을 직접 표시한다. 앱 활성화와 컨트롤러 준비를 기다리고, 취소·빈 입력은 저장하지 않으며 기존 WatchStore 경로로 위치와 함께 저장한다. 서버 검사 및 [Verify 42489896330](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42489896330)의 웹 검사·iPhone/Watch 빌드·Watch 단위 테스트 통과. [Xcode Cloud](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/26e654fc-198d-4a56-8870-0158555d6ab0)는 pending이고 TestFlight 및 워치 콜드·웜 실행, 입력창, 취소, 반복, 위치·저장 및 오프라인 전송은 실기기 미검증이다. 이전 방식의 호출 오류는 기록되지 않아 실제 실패 원인은 확인되지 않았다.
- [PR #12](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/12)를 main `d4713906f4d42e0bb57f85c70ce356b4d5a77724`에 squash 머지했다. 모든 Watch 컴플리케이션 형태에 마이크와 `기록`을 표시한다. 서버 검사 및 [Verify 42487565264](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42487565264) 웹 검사·iPhone/Watch 빌드·Watch 단위 테스트 통과. [Xcode Cloud](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/d0a18f1b-297a-4f4f-91cf-5dd308997b1e)는 pending. 실제 가독성·터치 영역·TestFlight는 미확인이다. 사용자는 직전 입력 자동 표시 시도가 기존과 같다고 보고했으나 실행한 설치 빌드와 원인은 미확인이다.
- [PR #11](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/11)을 main `4679d9cc4447ddc9a9601bd542af4fb875f1b21b`에 squash 머지했다. Watch의 `거기서 기록` App Intent에서 완료·중복 문구를 제거하고 컴플리케이션 탭 시 같은 App Intent의 입력 요청을 시도한다. 오류·취소 시 기존 기록 화면을 사용한다. 서버 검사와 [Verify 42484722488](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42484722488)의 웹 검사, iPhone·Watch 빌드 및 Watch 단위 테스트 통과. 이전 실행은 Watch 시뮬레이터 연결 시간 초과로 중단했다. [Xcode Cloud](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/d04f4668-e635-440f-b97f-f4ce56ab08a3)는 pending, TestFlight·실기기는 미확인이다. 워치 전용 App Shortcut이 아이폰과 단축어 컴플리케이션 목록에 보이지 않는다는 사용자 실기기 확인이 있다.
- [PR #10](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/10)을 main `1d1806e8f6ac9d0c451b58c25ca965727d8a77b4`에 squash 머지했다. Watch 페이스의 모든 컴플리케이션 형태에서 마이크 아이콘을 표시하고 선택 목록 이름·VoiceOver 레이블과 기록 화면 URL을 유지한다. 서버 검증 및 [Verify 42475078579](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42475078579)의 웹·코어 검사, iPhone·Watch 빌드, Watch 단위 테스트가 통과했다. [Xcode Cloud 빌드](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/044848d6-daf8-4140-aea9-a85816fbb6a5)는 pending이며 TestFlight·실기기는 미확인이다.
- [PR #9](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/9)을 사용자 요청으로 main `7b85911159d61c6ec41363b09b4bfced7e1ec9ff`에 squash 머지했다. 검증 head `31e3946480d5f4effd03cc737e4b8c1094816bbb`, [Verify 42453221368](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42453221368)에서 웹 빌드·타입 검사·테스트, iPhone·Watch 빌드 및 Watch 단위 테스트 전체 통과. [Xcode Cloud 빌드](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/a82b7ad2-08ac-43fb-bd1b-9d22f64a0a2f)는 pending, TestFlight·실기기 미확인이다.
- `YYYY-Www.md` 주제 제목에 별 버튼을 표시하고 파일에 ⭐를 추가·해제한다. 현재 `###` 형식과 과거 `##` 형식을 지원하며 복수 별은 해제 시 함께 제거한다. iOS는 파일 조정 중 원문을 바이트 비교하고 웹은 쓰기 권한 요청 후 본문을 비교한다. 기기 간 동시 쓰기와 iCloud 전파 전체가 원자적으로 보장되는 것은 아니다. 실제 iPhone 권한·iCloud 동기화·관심사 자동 반영은 미검증이다.
- [PR #8](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/8)을 사용자 요청으로 squash 머지했다. main `c2c7cc99f6c66ce4181c965a17b5de368667a27f`, 검증 head `441b6f32ddbbb18ad2430256c45115cbc98ae1a1`. [Verify 42373896403](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42373896403)에서 웹 빌드·타입 검사·테스트, iPhone·Watch 빌드 및 Watch 단위 테스트 통과. [Xcode Cloud 빌드](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/bea91207-679f-49d1-b34d-8c26ba4acee6)는 pending이고 TestFlight 및 실기기는 미확인이다.
- 문서 상세 화면의 왼쪽 가장자리에서 오른쪽으로 밀면 목록으로 돌아간다. 세로 이동·짧은 이동·다중 터치는 제외한다. Watch 컴플리케이션의 자동 메모 입력 시트·포커스는 제거했고 기존 마이크 버튼 기록 화면을 연다. iPhone 제스처 및 Watch 화면·입력은 실기기 미검증이다.
- [PR #7](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/7)을 사용자 요청으로 squash 머지했다. main `1ef84ea22344bf81289f268a2e409ee31e680acc`, 검증 head `a7c7ebcbaafbd7b501ae5e26f650ce77cd0dfded`. [Verify 42356494923](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42356494923)은 머지 당시 Watch 단위 테스트가 진행 중이었으나 이후 전체 성공했다. [Xcode Cloud 빌드](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/6e7aea86-d606-4623-abdc-7a0a651a38d4)의 커밋 상태도 success다. TestFlight 및 실기기는 미확인이다.
- 문서 탭 목록의 둥근 버튼 테두리를 제거하고 구분선 형태로 바꿨다. 본문은 frontmatter를 숨긴 뒤 Markdown 및 GFM 표·체크 목록을 렌더링한다. HTML은 실행하지 않는다. Obsidian 위키링크·로컬 첨부 연결은 별도 구현하지 않았다. 서버 전체 빌드·타입 검사·테스트와 `ios:sync` 통과. 원격 CI·iPhone 실기기 화면은 미검증이다.
- [PR #6](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/6)을 사용자 요청으로 공개 저장소 main에 squash 머지했다. main 커밋 `3eec4af32b0be4a5b76627d876a61f920afd052c`, 검증 head `afa0e091cff68cf5b3cd36b46ab0bb80626de427`. 문서 탭과 Watch 입력 시도, 시뮬레이터 버전 파싱 수정 포함. 사용자는 저장소를 추후 비공개로 전환하겠다고 했으며 전환은 아직 하지 않았다.
- [Verify 42353035525](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/42353035525) 전체 성공: TS 빌드·타입 검사·테스트, iPhone 빌드(Watch 포함), Watch 단위 테스트. 최초 검증은 새 시뮬레이터 런타임의 접미사 파싱 오류로 Apple 컴파일 전에 실패했으며 워크플로 수정 후 통과했다.
- 새 main의 `GEOgiseo | GEOgiseo` 상태 pending 및 [Cloud 빌드 1af3e237-d85a-4c39-9f10-591a27f6b62c](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/1af3e237-d85a-4c39-9f10-591a27f6b62c) 연결로 자동 실행을 확인했다. 빌드 최종 결과·TestFlight 처리·설치 가능 여부는 아직 확인하지 못했다. 이 결과 문서만을 위해 main을 추가 push하지 않는다.

- PR #6: iPhone 두 번째 탭을 날짜·장소 메모 목록에서 읽기 전용 문서 탭으로 교체했다. 메모 보관함과 별도로 폴더를 선택하고 하위 폴더의 Markdown 원문을 읽는다. iOS 북마크는 별도 저장하며 탭 진입·수동 새로고침 시 다시 읽는다. YAML frontmatter는 화면에서 숨기고 본문은 Markdown 원문으로 표시한다. 웹 폴더 핸들은 재실행 후 다시 선택해야 한다. 지도·메모 저장 경로는 유지한다.
- 서버 전체 빌드·타입 검사·테스트 및 `ios:sync` 통과. 읽기 폴더의 하위 문서·실패·권한 오류 테스트를 추가했다. Apple 빌드와 원격 CI 결과는 위와 같으며 TestFlight·실기기 폴더 권한/iCloud 반영은 미검증이다.
- Watch 컴플리케이션의 자동 입력 시도는 사용자 피드백으로 위 작업 브랜치에서 제거했다. 기존 앱 내 `TextFieldLink`는 유지한다. 이전의 iPhone 단축어 안내는 해당 App Intent가 Watch 전용이어서 검증되지 않았다.

- 서버 체크아웃·저장소별 SSH·Git 작성자 설정 완료. D+Day 저장소·전역 SSH/Git 설정은 변경하지 않았다. 기존 원격 개발·검증 환경은 PR #4에서 구성했다.
- 이전 main: `816649da172dc24da5b1e2dfb2ce0f51de5aaf18`([PR #5](https://github.com/JaeHyeon-Jo/GEOgiseo/pull/5) 머지). 사용자가 “메인에 머지 했어?” 후 “진행해”로 커밋·PR 검증·main 머지와 기존 Cloud 후속 빌드 확인을 승인했다. 원격 merged/closed·서버 main fast-forward 확인. 검증한 head `e95aef7b86318a77b6caac66c7a926565811a73c`와 머지 결과의 파일 트리는 동일하다.
- 즐겨찾기 폴더 저장 구현 완료. iOS VaultAccess와 웹 File System Access에 고정 JSON 파일 읽기·쓰기를 추가했다. 재연결/재실행/수동 새로고침으로 복원하며 추가·수정·삭제는 파일 저장 성공 후 화면에 반영한다. 복원 후 Watch 장소 동기화·대기 메모 처리를 진행한다. 기존 Markdown 경로 제한·보안 스코프·플러그인 등록은 유지한다.
- 서버 전체 TS 빌드·타입 검사·테스트, 최종 소스의 `ios:sync`·커스텀 Swift 플러그인 3개 등록·diff 검사 통과. 웹 테스트는 기존 7개에 복원·이관·빈 목록·손상/권한/쓰기 실패 등을 검사하는 22개를 추가했다.
- [Verify run 41254904251](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/41254904251) 전체 성공: TS 테스트 69개(core 27·web 29·MCP 13), Xcode 27.1·iOS 27.1 iPhone Duo 빌드(Watch 포함), watchOS 27.0 Apple Watch Ultra 4 단위 테스트 4개 통과. 최초 Apple 작업은 Watch 시뮬레이터의 `Application has termination assertions` 실행 오류로 테스트 시작 전에 실패했으며, 코드 변경 없이 실패 작업만 재시도해 통과했다. 로그는 Git 제외 `.local/verification-favorites-20261101/`에 보관한다.
- GitHub Actions 오류 제보 후 재확인: 최신 Verify의 attempt 2 및 [main Pages 배포 41255757859](https://github.com/JaeHyeon-Jo/GEOgiseo/actions/runs/41255757859)의 build/deploy 모두 success다. 최근 실행 목록에는 새 실패가 없으며, 확인된 실패는 위 Verify attempt 1의 Watch 실행 오류다. 사용자가 본 실패 알림이 해당 attempt인지 자체는 미확인이다. 추가 코드 수정·재실행·push는 하지 않았다.
- 새 main의 `GEOgiseo | GEOgiseo` pending과 [Cloud 빌드 2664be47-8ec2-4577-a869-b81798084448](https://appstoreconnect.apple.com/teams/7b082e5e-b72d-483e-aef2-ba1ba57e9d43/apps/6829224561/ci/builds/2664be47-8ec2-4577-a869-b81798084448) 연결로 자동 실행 시작을 확인했다. 빌드 최종 결과·TestFlight 설치 가능 여부는 미확인이다.
- 머지 결과 문서는 중복 배포를 피하도록 서버 로컬에 기록한다. 이 기록만을 위해 main을 추가 push하지 않는다.

## 미확인 사항과 다음 일

- 할 일 브랜치를 원격 Verify 또는 Mac에서 빌드하고 별도 테스트 폴더와 목록으로 Siri 신규 등록, 앱 실행·복귀, 권한 재허용, 동명 목록 구분, 기한과 완료 왕복, 파일 변경·삭제 후 재동기화 및 iCloud 전달 지연을 확인한다.
- 실기기에서 D+Day 권한 중지 후 하나의 활동을 가져와 기존 미리 알림의 이어받기와 다음 차례 갱신을 검증한다. 이관 전까지 다음 차례 생성은 기존 D+Day가 담당한다. 기존 회사 저장은 개인 메모를 먼저 쓰므로 회사 OneDrive로 완전히 분리할 때 별도 논의한다.

- 실제 iPhone에서 최초 연결과 재실행의 대기 시간, iCloud에서 내려받는 중에 동명 메모 저장, 외부 파일 변경·삭제 및 수동 새로고침, Watch 동시 저장을 확인한다.

- 새 iPhone 빌드에서 `회사 저장`으로 개인 보관함에 메모가 남고 회사 OneDrive의 `Vault/01_Daily`에 파일을 한 건 저장할 수 있는지 확인한다. 취소 후 개인 메모, 저장 완료 표시와 이력에서 원본 열기, PC 오늘 탭의 카드 제목과 기본·지정 상태를 확인한다.
- 기존 iPhone 빌드에서는 메모의 `회사 → 저장`에서 연 폴더 선택 화면을 닫고 `파일 앱으로 저장`으로 건별 경로를 확인할 수 있다. 수정 빌드에서는 회사 폴더를 연결하지 않은 상태에서 `회사 → 저장`으로 바로 파일 저장 화면을 연다. 회사 OneDrive가 활성이라면 `업무 인박스`에 예시 메모 `테스트.md`를 저장하고 회사 PC에서 연다. 키보드가 열린 상태의 새 메모 취소와 기존 메모 닫기도 한 번의 터치로 동작하는지 확인한다.
- Watch 실기기의 한 줄·모서리·직사각형·원형 슬롯에서 마이크만 보이고 탭하면 기록 화면이 열리는지 확인한다. 특히 watchOS가 직접 그리는 한 줄 슬롯의 표시를 확인한다.
- 문서 폴더의 iCloud 접근·재시작 복원·변경/새로고침 및 Markdown 원문 가독성을 iPhone에서 검증한다. Watch 변경은 원격 Apple 빌드 후 실기기에서 컴플리케이션의 콜드/웜 실행, 입력 화면·받아쓰기 자동 시작 여부, 취소·반복·저장·오프라인 전송을 확인한다.

- main 반영에 따른 Cloud 자동 시작은 확인했다. 새 빌드 최종 상태·Archive 배포 후속 작업·TestFlight 그룹과 설치 가능 여부는 App Store Connect에서 별도 확인 필요. 커밋 success만으로 TestFlight 배포 완료를 단정하지 않는다.
- 후속 변경은 작업 브랜치 → PR Verify → main 반영 → 기존 Cloud 빌드/배포 확인 순서로 진행한다.
- 즐겨찾기 변경의 원격 Apple 컴파일·Watch 단위 테스트는 통과했다. 실기기에서 기존 즐겨찾기 이관 → 앱 삭제 → 같은 외부 폴더 재연결 → 장소·이모지·반경·태그 복원을 검증한다. 복원에는 폴더/JSON 파일이 남아 있어야 하며 앱 삭제로 함께 제거되는 폴더는 보존을 보장하지 않는다. 폴더 권한은 재설치 후 사용자가 다시 부여해야 한다. 실시간 다중 기기 병합은 구현하지 않았으며 외부 파일 변경은 재실행/수동 새로고침으로 반영한다.
- GPS·Vault 폴더 권한·iCloud 왕복·WatchConnectivity·컴플리케이션·단축어는 실제 기기로 확인한다.
