#!/bin/sh

set -e

cd "${CI_PRIMARY_REPOSITORY_PATH}"

if source_commit=$(git rev-parse --verify HEAD 2>/dev/null); then
    printf 'GEOgiseo source commit: %s\n' "${source_commit}"
fi

run_step() {
    step_name=$1
    shift
    printf 'GEOgiseo: %s\n' "${step_name}"
    "$@" || {
        status=$?
        printf 'GEOgiseo: %s failed (exit %s)\n' "${step_name}" "${status}" >&2
        exit "${status}"
    }
}

has_node_22() {
    command -v node >/dev/null 2>&1 && command -v npx >/dev/null 2>&1 &&
        node -e 'process.exit(process.versions.node.startsWith("22.") ? 0 : 1)' >/dev/null 2>&1
}

# GitHub Verify와 같은 Node 메이저 버전을 전역 링크 없이 사용한다.
if ! has_node_22; then
    run_step 'Install Node.js 22 with Homebrew' brew install node@22
    node_prefix=$(brew --prefix node@22)
    export PATH="${node_prefix}/bin:${PATH}"
fi
run_step 'Check Node.js 22 and npx' has_node_22
node --version
npx --version

run_step 'Install pnpm workspace dependencies' npx --yes pnpm@10.33.0 install --frozen-lockfile
run_step 'Build workspace core' npx --yes pnpm@10.33.0 --filter @geogiseo/core build
run_step 'Build and copy iOS web assets' npx --yes pnpm@10.33.0 --filter @geogiseo/web ios:sync

# TestFlight 빌드 로그에서 iPhone 앱에 복사된 웹 번들을 확인할 수 있다.
for web_asset in GEOgiseoApps/web/ios/App/App/public/assets/*.js; do
    [ -f "${web_asset}" ] || continue
    printf 'Embedded iOS web asset: %s\n' "${web_asset##*/}"
done

# Capacitor iOS 프로젝트가 참조하는 CocoaPods 워크스페이스를 생성한다.
cd "${CI_PRIMARY_REPOSITORY_PATH}/GEOgiseoApps/web/ios/App"
run_step 'Install CocoaPods dependencies' pod install
