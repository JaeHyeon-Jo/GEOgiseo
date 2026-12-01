//
//  AddMemoIntent.swift
//  GeoWatch Watch App
//
//  Siri로 손 안 대고 기록: "거기서 메모" → Siri가 내용을 물어봄 → 말하면 저장.
//  앱 화면을 띄우지 않고 백그라운드에서 위치와 함께 저장한 뒤 폰으로 전송 큐에 넣는다.
//

import AppIntents
import CoreLocation
import MapKit
import WatchConnectivity

struct AddMemoIntent: AppIntent {
    static var title: LocalizedStringResource = "거기서 기록"
    static var description = IntentDescription("지금 있는 곳에서 음성 메모를 남깁니다.")

    @Parameter(title: "내용", requestValueDialog: "뭐라고 적을까요?")
    var text: String

    func perform() async throws -> IntentResultContainer<Never, Never, Never, Never> {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else {
            throw $text.needsValueError("뭐라고 적을까요?")
        }

        let capturedAt = Date()
        // perform()은 메인 액터가 아니므로 저장소 접근은 메인 액터로 넘긴다.
        await MainActor.run { WatchStore.shared.activate() }

        let fix = await OneShotLocation.capture(at: capturedAt)

        // 세션 활성화를 잠깐 기다려야 바로 전송 큐에 들어간다.
        // (못 기다려도 미전송 메모는 다음 활성화 때 자동 재전송됨)
        for _ in 0..<20 where WCSession.default.activationState != .activated {
            try? await Task.sleep(for: .milliseconds(100))
        }

        _ = await MainActor.run {
            WatchStore.shared.addFromIntent(
                text: t, location: fix.location, place: fix.place, capturedAt: capturedAt
            )
        }

        return .result()
    }
}

struct GeoWatchShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AddMemoIntent(),
            phrases: [
                "\(.applicationName) 메모",
                "\(.applicationName)에 메모",
                "\(.applicationName) 기록",
                "\(.applicationName) 적어",
                "\(.applicationName) 적어줘",
                "\(.applicationName)에 적어줘"
            ],
            shortTitle: "기록",
            systemImageName: "mic.fill"
        )
    }
}

// MARK: - 기록용 1회성 위치

/// 앱과 단축어에서 기록할 때 이전에 표시했던 좌표와 무관하게 위치를 구한다.
enum OneShotLocation {
    static func capture(at capturedAt: Date) async -> (location: CLLocation?, place: String?) {
        let location = await fetch(requestedAt: capturedAt)
        let place = await placeName(for: location)
        return (location, place)
    }

    nonisolated static func isUsable(_ location: CLLocation, requestedAt: Date, now: Date = Date()) -> Bool {
        // 위치 서비스가 처음 전달하는 값은 직전 측위 결과일 수 있다.
        CLLocationCoordinate2DIsValid(location.coordinate)
            && location.horizontalAccuracy.isFinite
            && location.horizontalAccuracy >= 0
            && location.timestamp >= requestedAt.addingTimeInterval(-5)
            && location.timestamp <= now
    }

    static func fetch(requestedAt: Date, timeout: Duration = .seconds(4)) async -> CLLocation? {
        let status = CLLocationManager().authorizationStatus
        guard status == .authorizedWhenInUse || status == .authorizedAlways else { return nil }

        return await withTaskGroup(of: CLLocation?.self) { group in
            group.addTask {
                do {
                    for try await update in CLLocationUpdate.liveUpdates() {
                        if update.authorizationDenied || update.authorizationDeniedGlobally || update.authorizationRestricted {
                            return nil
                        }
                        if let location = update.location, isUsable(location, requestedAt: requestedAt) {
                            return location
                        }
                    }
                } catch {}
                return nil
            }
            group.addTask {
                try? await Task.sleep(for: timeout)
                return nil
            }
            let first = await group.next() ?? nil
            group.cancelAll()
            return first
        }
    }

    static func placeName(for location: CLLocation?, timeout: Duration = .seconds(2)) async -> String? {
        guard let location else { return nil }
        return await withTaskGroup(of: String?.self) { group in
            group.addTask {
                guard !Task.isCancelled, let request = MKReverseGeocodingRequest(location: location) else {
                    return nil
                }
                return await withTaskCancellationHandler {
                    guard let mapItem = try? await request.mapItems.first else { return nil }
                    return mapItem.address?.shortAddress ?? mapItem.name
                } onCancel: {
                    request.cancel()
                }
            }
            group.addTask {
                try? await Task.sleep(for: timeout)
                return nil
            }
            let first = await group.next() ?? nil
            group.cancelAll()
            return first
        }
    }
}
