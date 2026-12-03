# 원격 개발·검증·배포

## Linux 서버

작업 폴더는 `/home/isidol11/projects/geogiseo-ios`다. 먼저 `AI_CONTEXT.md`와 작업 트리를 확인한다. 아래 브랜치 전환은 미완료 변경이 없을 때 실행한다.

```sh
cd /home/isidol11/projects/geogiseo-ios
git status --short --branch
git fetch origin
git switch main
git pull --ff-only origin main
git switch -c feature/change-name
bash scripts/pnpm.sh install --frozen-lockfile --store-dir .local/pnpm-store
bash scripts/pnpm.sh -r build
bash scripts/pnpm.sh -r typecheck
bash scripts/pnpm.sh -r test
```

이 체크아웃의 `.git/config`에만 기존 사용자 SSH 설정을 지정했다. 다른 장비에서는 해당 장비의 GitHub 인증을 사용한다.

코어 빌드 후 `bash scripts/pnpm.sh --filter @geogiseo/web dev --host 127.0.0.1`로 웹을 실행한다. 접속 PC에서 `ssh -N -L 5173:127.0.0.1:5173 <기존 SSH 접속 대상>`을 실행하고 `http://localhost:5173`으로 접속한다. 네이티브 지도·Watch 기능은 iPhone/Watch에서 확인한다.

## PR 검증

변경 파일을 선택해 커밋·push하고 main 대상 PR을 열면 Actions의 `Verify`가 실행된다. main에 워크플로가 반영된 뒤 Actions → Verify → Run workflow에서 브랜치를 선택할 수도 있다.

1. Ubuntu: 잠금 파일 설치 → 전체 TS 빌드 → 타입 검사 → 전체 테스트.
2. Xcode 27: 잠금 파일 설치 → 코어 빌드 → `ios:sync` → `pod install --deployment`.
3. 최신 설치 iPhone 시뮬레이터로 `GEOgiseo` 스킴을 빌드한다. 임베드된 Watch 앱·컴플리케이션도 포함한다.
4. Watch 시뮬레이터로 기존 단위 테스트 4개를 실행한다. UI 테스트는 제외하며 결과 `.xcresult`를 7일 보관한다.

Apple 명령은 `App.xcworkspace`를 사용한다. PR 검증에는 배포 인증서나 App Store Connect 키가 필요 없다. iPhone 테스트 타깃은 아직 없어 iPhone은 빌드만 확인한다.

## Mac에서 실행

Xcode 27, iOS·watchOS 시뮬레이터, Node 22 이상, pnpm 10.33.0, CocoaPods를 준비한다. 기존 체크아웃을 업데이트하고 실행한다.

```sh
pnpm install --frozen-lockfile
pnpm --filter @geogiseo/core build
pnpm --filter @geogiseo/web ios:sync
cd GEOgiseoApps/web/ios/App
pod install --deployment
open App.xcworkspace
```

`GEOgiseo` 스킴으로 iPhone을 실행하고 `GeoWatch Watch App` 스킴으로 Watch를 실행·테스트한다. 최소 iOS 15.0, watchOS 26.5다. 기존 네이티브 프로젝트가 있으므로 `cap add ios`는 실행하지 않는다. 웹 변경 후 코어 빌드·`ios:sync`를 다시 실행한다. 플러그인 의존성을 바꾸면 Podfile·잠금 파일을 함께 검토한다.

## Xcode Cloud·TestFlight

기존 Cloud product·앱을 유지한다. product ID: `3f59db3d-244a-49b3-96f4-c4ad7545aaab`, App Store Connect 앱 ID: `6829224561`.

- 번들 ID: `app.geogiseo`, Watch `app.geogiseo.watchkitapp`, 컴플리케이션 `app.geogiseo.watchkitapp.GeoWatchComplication`.
- 공유 스킴: `GEOgiseo`, 작업 공간: `GEOgiseoApps/web/ios/App/App.xcworkspace`.
- `ci_post_clone.sh`: 의존성 설치 → 코어 빌드 → iOS 자산·플러그인 등록 복원 → CocoaPods 설치.
- `ci_post_xcodebuild.sh`: Cloud 배포 서명 오류 진단을 빌드 로그에 출력.

main 반영 후 커밋의 `GEOgiseo | GEOgiseo` 상태와 연결된 Cloud 빌드를 확인한다. [App Store Connect](https://appstoreconnect.apple.com/apps/6829224561/ci)에서 시작 조건(main 변경)·Archive 배포 범위·TestFlight 내부 그룹 후속 작업을 확인한다. 저장소 manifest만으로 이 설정을 판정할 수 없다. 빌드 성공·업로드 후 처리·TestFlight 설치 가능 여부를 구분해 기록한다.

웹 배포는 기존 `.github/workflows/deploy.yml` 담당. Pages는 `VITE_BASE=/GEOgiseo/`, iOS는 `/`를 사용한다. 사용자 Vault·API 키·인증서·캐시는 커밋하지 않는다.

공식 참고: [Xcode Cloud 최초 설정](https://developer.apple.com/documentation/xcode/configuring-your-first-xcode-cloud-workflow), [배포 워크플로](https://developer.apple.com/documentation/xcode/creating-a-workflow-that-builds-your-app-for-distribution), [GitHub 실행기](https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run).

## 이전 앱 버전의 회사 메일 발송 서버

현재 앱의 `회사 저장`은 iOS 파일 저장 화면을 열며, 아래는 PR #18에서 제공한 앱과 독립 발송 서비스의 연결 방법이다.

[Resend에서 발신 도메인을 확인](https://resend.com/docs/dashboard/domains/introduction)한 뒤 서버의 Git 제외 환경 파일에 아래 값을 저장한다. 발송 서비스 키는 서버 환경에 두고, 아이폰에는 받는 주소와 서버 URL, 이 서비스 전용 연결 키를 입력한다.

| 환경 변수 | 값 |
|---|---|
| `RESEND_API_KEY` | 발송 서비스 키 |
| `GEO_COMPANY_MAIL_FROM` | 인증한 도메인의 발신 주소 |
| `GEO_COMPANY_MAIL_RECIPIENTS` | 허용할 받는 주소. 여러 주소는 쉼표로 구분 |
| `GEO_COMPANY_MAIL_TOKEN` | 서버와 아이폰에 설정할 무작위 연결 키 |
| `GEO_COMPANY_MAIL_PORT` | 선택. 기본 `8787` |

연결 키는 `node -p "require('node:crypto').randomBytes(32).toString('base64url')"`로 생성할 수 있다. 서버 환경 파일은 소유자만 읽을 수 있게 두고, HTTPS 역방향 프록시에서 `/company-mail`을 로컬 `127.0.0.1:8787`의 같은 경로에 연결한다.

```sh
node --env-file=.local/company-mail.env services/company-mail/server.mjs
node --test services/company-mail/server.test.mjs
```

iPhone의 `설정 → 회사 메일`에서 받는 주소를 입력하고, `발송 서버 연결`에 외부 HTTPS 주소와 연결 키를 지정한다. `회사 → 저장`은 제목·본문 및 `.md` 첨부를 요청하고 `문서 → 회사 메일`에 기기 내 이력을 남긴다. `발송 접수됨`은 메일 서비스 접수 상태다. 실제 수신은 받는편지함에서 확인한다. 재시도는 같은 요청 ID로 23시간 동안 할 수 있다. 끝까지 결과를 확인하지 못했으면 받은편지함에서 먼저 확인한다.

서버 테스트는 모의 발송 서비스를 사용한다. 운영 연결은 예시 메모 한 건으로 회사 PC 수신, 본문 및 첨부를 확인한다.
