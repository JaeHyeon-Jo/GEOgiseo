import Foundation
import Capacitor
import UIKit
import UniformTypeIdentifiers

/**
 * 사용자가 고른 폴더(예: iCloud Drive의 옵시디언 vault)에 `.md` 노트를 읽고 쓴다.
 */
@objc(VaultAccessPlugin)
public class VaultAccessPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "VaultAccessPlugin"
    public let jsName = "VaultAccess"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readNotes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeNote", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "exportNote", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "replaceTask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "replaceWeekly", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteNote", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readPlaces", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readDPlusDay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writePlaces", returnType: CAPPluginReturnPromise)
    ]

    private var pickCall: CAPPluginCall?
    private var exportFile: URL?
    private let fileQueue = DispatchQueue(label: "app.geogiseo.vault-files", qos: .userInitiated)
    // iCloud 본문 다운로드가 저장·즐겨찾기·폴더 확인을 가로막지 않게 한다.
    private let taskQueue = DispatchQueue(label: "app.geogiseo.task-files", qos: .utility)
    private let scanQueue = DispatchQueue(label: "app.geogiseo.vault-scan", qos: .utility)
    private let activityQueue = DispatchQueue(label: "app.geogiseo.activities", qos: .utility)
    private let maximumNoteSize = 5 * 1024 * 1024
    private let maximumPlacesSize = 1024 * 1024
    private let placesFilename = "geogiseo-places.json"

    // MARK: - 폴더 선택

    @objc func pickFolder(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.presentPicker(call)
        }
    }

    @objc func exportNote(_ call: CAPPluginCall) {
        guard let filename = call.getString("filename"), isMarkdownFilename(filename),
              let content = call.getString("content"), content.utf8.count <= maximumNoteSize else {
            call.reject("5MB 이하의 Markdown(.md) 파일만 내보낼 수 있습니다.")
            return
        }
        fileQueue.async {
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            let file = directory.appendingPathComponent(filename)
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                try content.write(to: file, atomically: true, encoding: .utf8)
                DispatchQueue.main.async {
                    self.presentPicker(call, exporting: file)
                }
            } catch {
                try? FileManager.default.removeItem(at: directory)
                call.reject("내보낼 파일 준비 실패: \(error.localizedDescription)")
            }
        }
    }

    @MainActor
    private func presentPicker(_ call: CAPPluginCall, exporting file: URL? = nil) {
        guard pickCall == nil else {
            removeExportFile(file)
            call.reject("파일 또는 폴더 선택 화면이 이미 열려 있습니다.", "PICKER_IN_PROGRESS")
            return
        }
        guard let viewController = bridge?.viewController,
              viewController.viewIfLoaded?.window != nil, viewController.presentedViewController == nil else {
            removeExportFile(file)
            call.reject("파일 또는 폴더 선택 화면을 열 수 없습니다.", "PRESENTATION_UNAVAILABLE")
            return
        }
        let picker: UIDocumentPickerViewController
        if let file {
            picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
        } else {
            picker = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.folder], asCopy: false)
        }
        picker.delegate = self
        picker.allowsMultipleSelection = false
        picker.isModalInPresentation = true
        pickCall = call
        exportFile = file
        call.keepAlive = true
        viewController.present(picker, animated: true)
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pickCall else { return }
        let exporting = exportFile != nil
        finishPicker()

        guard let url = urls.first else {
            call.reject("저장 위치를 선택하지 않았습니다.", "CANCELLED")
            return
        }
        if exporting {
            call.resolve(["filename": url.lastPathComponent])
            return
        }

        do {
            let bookmark = try makeBookmark(url)
            call.resolve(["bookmark": bookmark, "name": url.lastPathComponent])
        } catch {
            call.reject("북마크 생성 실패: \(error.localizedDescription)")
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        let call = pickCall
        finishPicker()
        call?.reject("취소됨", "CANCELLED")
    }

    private func finishPicker() {
        pickCall?.keepAlive = false
        pickCall = nil
        removeExportFile(exportFile)
        exportFile = nil
    }

    private func removeExportFile(_ file: URL?) {
        if let file {
            try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
        }
    }

    @objc func checkFolder(_ call: CAPPluginCall) {
        guard let bookmark = call.getString("bookmark") else { call.reject("bookmark 가 필요합니다."); return }
        fileQueue.async {
            do {
                let (url, refreshed) = try self.resolveBookmark(bookmark)
                let didAccess = url.startAccessingSecurityScopedResource()
                defer { if didAccess { url.stopAccessingSecurityScopedResource() } }
                let values = try url.resourceValues(forKeys: [.isDirectoryKey, .isReadableKey])
                guard values.isDirectory == true, values.isReadable != false else {
                    throw self.vaultError(code: 2, description: "보관함 폴더에 접근할 수 없습니다.")
                }
                if let refreshed { call.resolve(["bookmark": refreshed]) }
                else { call.resolve([:]) }
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    // 개인 보관함 한 곳만 보호된 앱 캐시 디렉터리에 보관한다.
    // 목록과 접근 경로는 매번 다시 확인한다. 수동 새로고침은 모든 원문을 읽는다.
    private struct CachedNote: Codable {
        let modified: Date
        let created: Date?
        let size: Int
        let content: String
    }

    private struct NoteCache: Codable {
        let root: String
        var entries: [String: CachedNote] = [:]

        static func read(from url: URL?, root: String) -> NoteCache {
            guard let url, let data = try? Data(contentsOf: url),
                  let cache = try? PropertyListDecoder().decode(Self.self, from: data),
                  cache.root == root else { return NoteCache(root: root) }
            return cache
        }

        func save(to url: URL) {
            let encoder = PropertyListEncoder()
            encoder.outputFormat = .binary
            guard let data = try? encoder.encode(self) else { return }
            try? data.write(to: url, options: [.atomic, .completeFileProtection])
        }
    }

    // MARK: - 노트 읽기

    @objc func readNotes(_ call: CAPPluginCall) {
        guard let bookmark = call.getString("bookmark") else { call.reject("bookmark 가 필요합니다."); return }
        let useCache = call.getBool("useCache")
        // 문서 탭은 기존 읽기·Weekly 쓰기 순서를 유지하고 캐시를 사용하지 않는다.
        let tasks = call.getBool("tasks", false)
        let queue = tasks ? taskQueue : (useCache == nil ? fileQueue : scanQueue)
        queue.async { [weak self] in
            guard let self else { return }
            do {
                let (folderURL, refreshed) = try self.resolveBookmark(bookmark)
                let didAccess = folderURL.startAccessingSecurityScopedResource()
                defer { if didAccess { folderURL.stopAccessingSecurityScopedResource() } }

                let folderValues = try folderURL.resourceValues(forKeys: [.isDirectoryKey])
                guard folderValues.isDirectory == true else {
                    throw self.vaultError(code: 2, description: "폴더에 접근할 수 없습니다.")
                }
                var notes: [[String: String]] = []
                var skippedNoteCount = 0
                let root = self.canonicalURL(folderURL)
                let cacheURL: URL? = useCache == nil ? nil : FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)
                    .first?.appendingPathComponent("geogiseo-notes-v1.plist")
                let previous = NoteCache.read(from: useCache == true ? cacheURL : nil, root: root.path)
                var next = NoteCache(root: root.path)
                var reused = 0
                var remainingBytes = 12 * 1024 * 1024
                var keys: [URLResourceKey] = [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]
                if cacheURL != nil { keys += [.contentModificationDateKey, .creationDateKey] }
                let keySet = Set(keys)
                guard let enumerator = FileManager.default.enumerator(
                    at: folderURL,
                    includingPropertiesForKeys: keys,
                    options: tasks ? [.skipsHiddenFiles, .skipsPackageDescendants, .skipsSubdirectoryDescendants]
                        : [.skipsHiddenFiles, .skipsPackageDescendants],
                    errorHandler: { _, _ in skippedNoteCount += 1; return true }
                ) else {
                    throw self.vaultError(code: 2, description: "폴더를 열 수 없습니다.")
                }
                while let fileURL = enumerator.nextObject() as? URL {
                    guard fileURL.pathExtension.lowercased() == "md" else { continue }
                    do {
                        let values = try fileURL.resourceValues(forKeys: keySet)
                        guard values.isRegularFile == true,
                              values.isSymbolicLink != true,
                              (values.fileSize ?? 0) <= self.maximumNoteSize else {
                            skippedNoteCount += 1
                            continue
                        }
                        let safeURL = try self.validatedExistingNoteURL(fileURL, canonicalRoot: root)
                        let path = self.relativePath(of: safeURL, base: root)
                        let content: String
                        if cacheURL != nil, let modified = values.contentModificationDate,
                           let size = values.fileSize, size <= remainingBytes {
                            let entry: CachedNote
                            if let old = previous.entries[path], old.modified == modified,
                               old.created == values.creationDate, old.size == size {
                                entry = old
                                reused += 1
                            } else {
                                let text = try String(contentsOf: safeURL, encoding: .utf8)
                                entry = CachedNote(modified: modified, created: values.creationDate, size: size, content: text)
                            }
                            content = entry.content
                            next.entries[path] = entry
                            remainingBytes -= size
                        } else {
                            content = try String(contentsOf: safeURL, encoding: .utf8)
                        }
                        notes.append(["path": path, "content": content])
                    } catch {
                        // 파일 하나의 일시적 다운로드/인코딩 문제가 전체 vault 읽기를 막지 않게 한다.
                        skippedNoteCount += 1
                    }
                }

                if let cacheURL, useCache == false || reused != previous.entries.count || reused != next.entries.count {
                    next.save(to: cacheURL)
                }
                var result: [String: Any] = [
                    "notes": notes,
                    "skippedNoteCount": skippedNoteCount,
                ]
                if let refreshed = refreshed { result["bookmark"] = refreshed }
                call.resolve(result)
            } catch {
                call.reject("읽기 실패: \(error.localizedDescription)")
            }
        }
    }

    // MARK: - 노트 쓰기

    // 같은 기기에서 조정된 파일을 읽고 비교한 뒤에만 교체한다.
    @objc func replaceWeekly(_ call: CAPPluginCall) {
        replaceMarkdown(call, weekly: true)
    }

    @objc func replaceTask(_ call: CAPPluginCall) {
        replaceMarkdown(call, weekly: false)
    }

    private func replaceMarkdown(_ call: CAPPluginCall, weekly: Bool) {
        guard let bookmark = call.getString("bookmark"), let path = call.getString("path"),
              let expected = call.getString("expected"), let content = call.getString("content") else {
            call.reject("bookmark, path, expected, content 가 필요합니다."); return
        }
        guard !weekly || URL(fileURLWithPath: path).lastPathComponent.range(of: #"^\d{4}-W\d{2}\.md$"#, options: [.regularExpression, .caseInsensitive]) != nil,
              content.utf8.count <= maximumNoteSize else {
            call.reject("파일 이름 또는 크기를 확인해 주세요."); return
        }
        let queue = weekly ? fileQueue : taskQueue
        queue.async { [weak self] in
            guard let self else { return }
            do {
                let (folderURL, refreshed) = try self.resolveBookmark(bookmark)
                let didAccess = folderURL.startAccessingSecurityScopedResource()
                defer { if didAccess { folderURL.stopAccessingSecurityScopedResource() } }
                let candidate = try self.validatedNoteURL(for: path, in: folderURL)
                let values = try candidate.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
                guard values.isRegularFile == true, values.isSymbolicLink != true,
                      (values.fileSize ?? 0) <= self.maximumNoteSize else {
                    throw self.vaultError(code: 2, description: "Markdown 파일을 열 수 없습니다.")
                }
                var coordinationError: NSError?
                var operationError: Error?
                NSFileCoordinator().coordinate(writingItemAt: candidate, options: [], error: &coordinationError) { url in
                    do {
                        let current = try Data(contentsOf: url)
                        guard current == Data(expected.utf8) else { throw self.vaultError(code: 4, description: "파일이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.") }
                        try content.write(to: url, atomically: true, encoding: .utf8)
                    } catch { operationError = error }
                }
                if let error = coordinationError ?? operationError { throw error }
                var result: [String: Any] = [:]
                if let refreshed = refreshed { result["bookmark"] = refreshed }
                call.resolve(result)
            } catch { call.reject("파일 저장 실패: \(error.localizedDescription)") }
        }
    }

    @objc func writeNote(_ call: CAPPluginCall) {
        guard let bookmark = call.getString("bookmark"),
              let path = call.getString("path"),
              let content = call.getString("content") else {
            call.reject("bookmark, path, content 가 필요합니다."); return
        }
        guard content.utf8.count <= maximumNoteSize else {
            call.reject("노트는 5MB를 넘을 수 없습니다.")
            return
        }
        let keepBoth = call.getBool("keepBoth", false)
        let exclusive = call.getBool("exclusive", false)
        guard !keepBoth || isMarkdownFilename(path) else {
            call.reject("Markdown(.md) 파일 이름만 사용할 수 있습니다.")
            return
        }
        let queue = call.getBool("tasks", false) ? taskQueue : fileQueue
        queue.async { [weak self] in
            guard let self else { return }
            do {
                let (folderURL, refreshed) = try self.resolveBookmark(bookmark)
                let didAccess = folderURL.startAccessingSecurityScopedResource()
                defer { if didAccess { folderURL.stopAccessingSecurityScopedResource() } }

                var result: [String: Any] = [:]
                if keepBoth && exclusive {
                    let file = try self.validatedNoteURL(for: path, in: folderURL)
                    try self.writeMarkdown(content, to: file, keepBoth: true)
                    result["filename"] = path
                } else if keepBoth {
                    result["filename"] = try self.writeUniqueNote(content, filename: path, in: folderURL)
                } else {
                    let fileURL = try self.validatedNoteURL(for: path, in: folderURL)
                    try FileManager.default.createDirectory(at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
                    let safeURL = try self.validatedNoteURL(for: path, in: folderURL)
                    try self.writeMarkdown(content, to: safeURL, keepBoth: false)
                }
                if let refreshed = refreshed { result["bookmark"] = refreshed }
                call.resolve(result)
            } catch {
                call.reject("쓰기 실패: \(error.localizedDescription)")
            }
        }
    }

    private func writeUniqueNote(_ content: String, filename: String, in folderURL: URL) throws -> String {
        let values = try folderURL.resourceValues(forKeys: [.isDirectoryKey])
        guard values.isDirectory == true else {
            throw vaultError(code: 2, description: "보관함 폴더에 접근할 수 없습니다.")
        }
        let stem = (filename as NSString).deletingPathExtension
        for number in 1...1000 {
            let candidate = number == 1 ? filename : "\(stem)-\(number).md"
            let url = try validatedNoteURL(for: candidate, in: folderURL)
            do {
                try writeMarkdown(content, to: url, keepBoth: true)
                // 파일 제공자가 한글을 다른 정규화 형식으로 저장해도 같은 경로로 편집한다.
                if let actual = try? url.resourceValues(forKeys: [.nameKey]).name, actual == candidate {
                    return actual
                }
                return candidate
            } catch let error as CocoaError where error.code == .fileWriteFileExists {
                continue
            }
        }
        throw vaultError(code: 2, description: "같은 이름의 파일이 너무 많습니다.")
    }

    private func writeMarkdown(_ content: String, to file: URL, keepBoth: Bool) throws {
        var coordinationError: NSError?
        var writeError: Error?
        NSFileCoordinator().coordinate(writingItemAt: file, options: [], error: &coordinationError) { url in
            do {
                if keepBoth {
                    do {
                        _ = try FileManager.default.attributesOfItem(atPath: url.path)
                        throw CocoaError(.fileWriteFileExists)
                    } catch let error as CocoaError where error.code == .fileReadNoSuchFile || error.code == .fileNoSuchFile {
                        // 파일이 없을 때만 새로 쓴다.
                    }
                }
                try content.write(to: url, atomically: true, encoding: .utf8)
            } catch {
                writeError = error
            }
        }
        if let error = coordinationError ?? writeError { throw error }
    }

    // MARK: - 노트 삭제

    @objc func deleteNote(_ call: CAPPluginCall) {
        guard let bookmark = call.getString("bookmark"),
              let path = call.getString("path") else {
            call.reject("bookmark, path 가 필요합니다."); return
        }
        fileQueue.async { [weak self] in
            guard let self else { return }
            do {
                let (folderURL, refreshed) = try self.resolveBookmark(bookmark)
                let didAccess = folderURL.startAccessingSecurityScopedResource()
                defer { if didAccess { folderURL.stopAccessingSecurityScopedResource() } }

                let fileURL = try self.validatedNoteURL(for: path, in: folderURL)
                let safeURL = try self.validatedExistingNoteURL(fileURL, canonicalRoot: self.canonicalURL(folderURL))
                var coordinationError: NSError?
                var deleteError: Error?
                NSFileCoordinator().coordinate(writingItemAt: safeURL, options: .forDeleting, error: &coordinationError) { coordURL in
                    do { try FileManager.default.removeItem(at: coordURL) }
                    catch { deleteError = error }
                }
                if let error = coordinationError ?? deleteError { throw error }

                var result: [String: Any] = [:]
                if let refreshed = refreshed { result["bookmark"] = refreshed }
                call.resolve(result)
            } catch {
                call.reject("삭제 실패: \(error.localizedDescription)")
            }
        }
    }

    @objc func readDPlusDay(_ call: CAPPluginCall) {
        guard let bookmark = call.getString("bookmark") else { call.reject("폴더를 다시 선택해 주세요."); return }
        activityQueue.async {
            do {
                let (folderURL, refreshed) = try self.resolveBookmark(bookmark)
                let didAccess = folderURL.startAccessingSecurityScopedResource()
                defer { if didAccess { folderURL.stopAccessingSecurityScopedResource() } }
                let file = folderURL.appendingPathComponent("DPlusDay.sync.json", isDirectory: false)
                var result: [String: Any] = [:]
                var coordinationError: NSError?
                var readError: Error?
                NSFileCoordinator().coordinate(readingItemAt: file, options: [], error: &coordinationError) { url in
                    do {
                        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
                        guard values.isRegularFile == true, values.isSymbolicLink != true,
                              let size = values.fileSize, size <= self.maximumNoteSize else {
                            throw self.vaultError(code: 2, description: "5MB 이하의 D+Day 파일을 선택해 주세요.")
                        }
                        result["content"] = try String(contentsOf: url, encoding: .utf8)
                    } catch { readError = error }
                }
                if let error = coordinationError ?? readError { throw error }
                if let refreshed { result["bookmark"] = refreshed }
                call.resolve(result)
            } catch {
                call.reject("D+Day 동기화 파일을 읽지 못했어요. D+Day 설정에서 사용하는 Drive 폴더를 확인해 주세요.")
            }
        }
    }

    // MARK: - 즐겨찾기 (고정 파일만 접근, Markdown 노트 경로 검증은 유지)

    @objc func readPlaces(_ call: CAPPluginCall) {
        guard let bookmark = call.getString("bookmark") else { call.reject("bookmark 가 필요합니다."); return }
        fileQueue.async { [weak self] in
            guard let self else { return }
            do {
                let (folderURL, refreshed) = try self.resolveBookmark(bookmark)
                let didAccess = folderURL.startAccessingSecurityScopedResource()
                defer { if didAccess { folderURL.stopAccessingSecurityScopedResource() } }

                // 폴더 자체의 접근 실패를 '즐겨찾기 파일 없음'으로 취급하지 않는다.
                let folderValues = try folderURL.resourceValues(forKeys: [.isDirectoryKey])
                guard folderValues.isDirectory == true else {
                    throw self.vaultError(code: 2, description: "보관함 폴더에 접근할 수 없습니다.")
                }
                var result: [String: Any] = ["content": NSNull()]
                do {
                    let fileURL = try self.placesURL(in: folderURL)
                    var coordinationError: NSError?
                    var readError: Error?
                    NSFileCoordinator().coordinate(readingItemAt: fileURL, options: [], error: &coordinationError) { coordURL in
                        do {
                            let values = try coordURL.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
                            guard values.isRegularFile == true, (values.fileSize ?? 0) <= self.maximumPlacesSize else {
                                throw self.vaultError(code: 2, description: "즐겨찾기 파일은 1MB 이하의 일반 파일이어야 합니다.")
                            }
                            result["content"] = try String(contentsOf: coordURL, encoding: .utf8)
                        } catch { readError = error }
                    }
                    if let error = coordinationError ?? readError { throw error }
                } catch {
                    let nsError = error as NSError
                    guard nsError.domain == NSCocoaErrorDomain,
                          [NSFileReadNoSuchFileError, NSFileNoSuchFileError].contains(nsError.code) else { throw error }
                }
                if let refreshed { result["bookmark"] = refreshed }
                call.resolve(result)
            } catch {
                call.reject("즐겨찾기 읽기 실패: \(error.localizedDescription)")
            }
        }
    }

    @objc func writePlaces(_ call: CAPPluginCall) {
        guard let bookmark = call.getString("bookmark"), let content = call.getString("content") else {
            call.reject("bookmark, content 가 필요합니다."); return
        }
        guard content.utf8.count <= maximumPlacesSize else {
            call.reject("즐겨찾기 파일은 1MB를 넘을 수 없습니다."); return
        }
        fileQueue.async { [weak self] in
            guard let self else { return }
            do {
                let (folderURL, refreshed) = try self.resolveBookmark(bookmark)
                let didAccess = folderURL.startAccessingSecurityScopedResource()
                defer { if didAccess { folderURL.stopAccessingSecurityScopedResource() } }
                let fileURL = try self.placesURL(in: folderURL)
                var coordinationError: NSError?
                var writeError: Error?
                NSFileCoordinator().coordinate(writingItemAt: fileURL, options: [], error: &coordinationError) { coordURL in
                    do { try content.write(to: coordURL, atomically: true, encoding: .utf8) }
                    catch { writeError = error }
                }
                if let error = coordinationError ?? writeError { throw error }
                var result: [String: Any] = [:]
                if let refreshed { result["bookmark"] = refreshed }
                call.resolve(result)
            } catch {
                call.reject("즐겨찾기 쓰기 실패: \(error.localizedDescription)")
            }
        }
    }

    private func placesURL(in folderURL: URL) throws -> URL {
        let url = folderURL.appendingPathComponent(placesFilename)
        do {
            let values = try url.resourceValues(forKeys: [.isSymbolicLinkKey])
            guard values.isSymbolicLink != true else {
                throw vaultError(code: 2, description: "즐겨찾기 파일에 심볼릭 링크를 사용할 수 없습니다.")
            }
        } catch {
            let nsError = error as NSError
            guard nsError.domain == NSCocoaErrorDomain,
                  [NSFileReadNoSuchFileError, NSFileNoSuchFileError].contains(nsError.code) else { throw error }
        }
        let safeURL = canonicalURL(url)
        try ensureInsideVault(safeURL, base: folderURL)
        return safeURL
    }

    // MARK: - 헬퍼

    private func isMarkdownFilename(_ filename: String) -> Bool {
        filename.lowercased().hasSuffix(".md") && !filename.hasPrefix(".")
            && !filename.contains("/") && !filename.contains("\\") && !filename.contains("\0")
    }

    private func makeBookmark(_ url: URL) throws -> String {
        let didAccess = url.startAccessingSecurityScopedResource()
        defer { if didAccess { url.stopAccessingSecurityScopedResource() } }
        let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
        return data.base64EncodedString()
    }

    private func resolveBookmark(_ bookmark: String) throws -> (URL, String?) {
        guard let data = Data(base64Encoded: bookmark) else {
            throw NSError(domain: "VaultAccess", code: 1, userInfo: [NSLocalizedDescriptionKey: "잘못된 북마크 형식"])
        }
        var isStale = false
        let url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &isStale)
        var refreshed: String?
        if isStale {
            let didAccess = url.startAccessingSecurityScopedResource()
            defer { if didAccess { url.stopAccessingSecurityScopedResource() } }
            if let newData = try? url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil) {
                refreshed = newData.base64EncodedString()
            }
        }
        return (url, refreshed)
    }

    private func validatedNoteURL(for path: String, in folderURL: URL) throws -> URL {
        guard !path.hasPrefix("/"), path.lowercased().hasSuffix(".md") else {
            throw vaultError(code: 2, description: "Markdown(.md) 노트 경로만 사용할 수 있습니다.")
        }
        let components = path
            .split(separator: "/", omittingEmptySubsequences: false)
            .filter { !$0.isEmpty && $0 != "." }

        guard !components.isEmpty,
              !components.contains("..") else {
            throw vaultError(code: 2, description: "잘못된 노트 경로")
        }

        let candidate = canonicalURL(components.reduce(folderURL) { url, component in
            url.appendingPathComponent(String(component))
        })
        try ensureInsideVault(candidate, base: folderURL)
        return candidate
    }

    /// 존재하는 가장 깊은 상위 경로까지만 심볼릭 링크를 해석하고 나머지 경로는 그대로 붙인다.
    /// resolvingSymlinksInPath()는 존재하는 경로에서만 /private/var → /var 로 바꾸므로,
    /// 아직 없는 새 파일을 그대로 해석하면 vault 경로와 prefix 가 어긋난다.
    private func canonicalURL(_ url: URL) -> URL {
        var existing = url.standardizedFileURL
        var pending: [String] = []
        while !FileManager.default.fileExists(atPath: existing.path), existing.pathComponents.count > 1 {
            pending.insert(existing.lastPathComponent, at: 0)
            existing.deleteLastPathComponent()
        }
        return pending.reduce(existing.resolvingSymlinksInPath()) { $0.appendingPathComponent($1) }
    }

    private func validatedExistingNoteURL(_ fileURL: URL, canonicalRoot: URL) throws -> URL {
        let resolved = canonicalURL(fileURL)
        guard resolved.pathExtension.lowercased() == "md" else {
            throw vaultError(code: 2, description: "Markdown(.md) 노트만 사용할 수 있습니다.")
        }
        try ensureInsideVault(resolved, canonicalRoot: canonicalRoot)
        return resolved
    }

    private func ensureInsideVault(_ candidate: URL, base folderURL: URL) throws {
        try ensureInsideVault(candidate, canonicalRoot: canonicalURL(folderURL))
    }

    private func ensureInsideVault(_ candidate: URL, canonicalRoot: URL) throws {
        let baseComponents = canonicalRoot.pathComponents
        let candidateComponents = candidate.pathComponents
        guard candidateComponents.count > baseComponents.count,
              Array(candidateComponents.prefix(baseComponents.count)) == baseComponents else {
            throw vaultError(code: 3, description: "선택한 폴더 밖의 파일에는 접근할 수 없습니다.")
        }
    }

    private func vaultError(code: Int, description: String) -> NSError {
        NSError(domain: "VaultAccess", code: code, userInfo: [NSLocalizedDescriptionKey: description])
    }

    private func relativePath(of fileURL: URL, base: URL) -> String {
        let baseComponents = base.standardizedFileURL.pathComponents
        let fileComponents = fileURL.standardizedFileURL.pathComponents
        if fileComponents.count > baseComponents.count,
           Array(fileComponents.prefix(baseComponents.count)) == baseComponents {
            return fileComponents.suffix(from: baseComponents.count).joined(separator: "/")
        }
        return fileURL.lastPathComponent
    }
}
