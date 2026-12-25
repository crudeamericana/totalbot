import AppKit
import SwiftUI

struct SetupOption: Identifiable {
    let value: String
    let label: String
    var id: String { value }
}

@MainActor
final class SetupController: ObservableObject {
    static let shared = SetupController()
    @Published var status = "Choose how ZipBot should think."
    @Published var options: [SetupOption] = []
    @Published var running = false
    @Published var ready = false
    @Published var signupCode: String?
    private var process: Process?
    private var input: FileHandle?
    private var buffer = Data()
    private var diagnostic = Data()
    private var quitting = false
    private var stopping = false
    private var hadError = false

    func start(_ name: String) {
        guard process == nil else { return }
        guard let url = Bundle.main.url(forResource: name, withExtension: "command") else {
            status = "The app bundle is incomplete. Reinstall the verified release."
            return
        }
        let p = Process()
        let stdin = Pipe(), stdout = Pipe(), stderr = Pipe()
        p.executableURL = URL(fileURLWithPath: "/bin/bash")
        p.arguments = [url.path, "--desktop"]
        p.standardInput = stdin
        p.standardOutput = stdout
        p.standardError = stderr
        buffer = Data(); diagnostic = Data()
        options = []; signupCode = nil; ready = false; stopping = false; hadError = false
        running = true; status = "Preparing ZipBot…"
        stdout.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil }
            DispatchQueue.main.async { self?.receive(data) }
        }
        stderr.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil }
            DispatchQueue.main.async {
                if let self = self, self.diagnostic.count < 2048 {
                    self.diagnostic.append(data.prefix(2048 - self.diagnostic.count))
                }
            }
        }
        p.terminationHandler = { [weak self] terminated in
            let code = terminated.terminationStatus
            DispatchQueue.main.async { self?.finished(code) }
        }
        do {
            process = p
            input = stdin.fileHandleForWriting
            try p.run()
        } catch {
            process = nil; input = nil; running = false
            status = "Couldn't start ZipBot. Retry or reinstall the verified release."
        }
    }

    private func receive(_ data: Data) {
        guard running, !stopping else { return }
        if buffer.count + data.count > 65536 {
            buffer = Data()
            stop()
            status = "Invalid setup response. Retry."
            return
        }
        buffer.append(data)
        while let newline = buffer.firstIndex(of: 10) {
            let line = Data(buffer[..<newline])
            buffer.removeSubrange(...newline)
            guard let event = try? JSONSerialization.jsonObject(with: line) as? [String: Any],
                  let kind = event["kind"] as? String else { continue }
            switch kind {
            case "status": status = event["text"] as? String ?? "Preparing ZipBot…"
            case "prompt":
                status = event["text"] as? String ?? "Continue setup?"
                options = (event["options"] as? [[String: String]] ?? []).compactMap {
                    guard let value = $0["value"], let label = $0["label"] else { return nil }
                    return SetupOption(value: value, label: label)
                }
            case "signup": signupCode = event["code"] as? String
            case "ready": ready = true; status = "ZipBot is ready. Open your assistant."
            case "error": status = event["text"] as? String ?? "Setup failed. Retry."; ready = false; hadError = true
            case "stopped": status = "ZipBot stopped. Your data is retained."; ready = false
            default: break
            }
        }
    }

    func answer(_ option: SetupOption) {
        guard options.contains(where: { $0.value == option.value }), let input = input,
              var data = try? JSONSerialization.data(withJSONObject: ["answer":option.value]) else { return }
        data.append(10)
        options = []
        do { try input.write(contentsOf: data) }
        catch { status = "Setup ended. Retry." }
    }

    func stop() {
        options = []; ready = false; signupCode = nil; stopping = true
        status = "Stopping ZipBot safely…"
        process?.interrupt()
    }

    private func finished(_ code: Int32) {
        process = nil; input = nil; running = false; ready = false; options = []; signupCode = nil
        if code != 0 && !diagnostic.isEmpty {
            // Only the fixed launcher writes stderr. The supervised Python runtime discards raw logs.
            let message = String(decoding: diagnostic, as: UTF8.self)
            status = message.trimmingCharacters(in: .whitespacesAndNewlines)
        } else if code != 0 && !hadError && !stopping {
            status = "Setup could not finish. Verify prerequisites and retry."
        } else if stopping {
            status = "ZipBot stopped. Your data is retained."
        }
        if quitting { NSApp.reply(toApplicationShouldTerminate: true) }
    }

    func requestQuit() -> NSApplication.TerminateReply {
        if process == nil { return .terminateNow }
        quitting = true
        stop()
        return .terminateLater
    }
}

@MainActor
final class LauncherDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        SetupController.shared.requestQuit()
    }
}

@main
struct ZipBotApp: App {
    @NSApplicationDelegateAdaptor(LauncherDelegate.self) var delegate
    var body: some Scene {
        WindowGroup("ZipBot") {
            LauncherView(controller: SetupController.shared)
                .frame(minWidth: 500, idealWidth: 560, minHeight: 500)
        }
        .windowResizability(.contentSize)
    }
}

struct LauncherView: View {
    @ObservedObject var controller: SetupController
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 12) {
                    Image(systemName: "bolt.fill")
                        .font(.system(size: 26, weight: .heavy))
                        .foregroundStyle(.white)
                        .frame(width: 48, height: 48)
                        .background(.indigo, in: RoundedRectangle(cornerRadius: 14))
                    VStack(alignment: .leading, spacing: 3) {
                        Text("ZipBot").font(.largeTitle.bold())
                        Text("Your AI assistant, on your terms.").foregroundStyle(.secondary)
                    }
                }
                Divider()
                if !controller.running {
                    Text("Start here").font(.headline)
                    Button { controller.start("Start") } label: {
                        Label("Run on this Mac", systemImage: "laptopcomputer").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent).controlSize(.large)
                    Text("Private AI. ZipBot checks your hardware before downloading a model.").font(.subheadline).foregroundStyle(.secondary)
                    Button { controller.start("Free") } label: {
                        Label("Use free cloud AI", systemImage: "cloud").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered).controlSize(.large)
                    Text("Connect your own free provider account after setup. Provider limits and terms apply.").font(.subheadline).foregroundStyle(.secondary)
                    Button("Stop local storage") { controller.start("Stop") }
                    Button("Install compatible update") { controller.start("Update") }
                    Text("Updates preserve your previous workspace and are refused if the database schema changes.").font(.caption).foregroundStyle(.secondary)
                }
                Divider()
                if controller.running && !controller.ready && controller.options.isEmpty {
                    ProgressView().controlSize(.small)
                }
                Text(controller.status).font(.callout)
                ForEach(controller.options) { option in
                    Button(option.label) { controller.answer(option) }.buttonStyle(.bordered)
                }
                if controller.ready {
                    Button("Open ZipBot") {
                        if let url = URL(string: "http://localhost:3000") { NSWorkspace.shared.open(url) }
                    }.buttonStyle(.borderedProminent)
                    if let code = controller.signupCode {
                        Text("New account? Copy your private setup code. Never share it.").font(.caption)
                        Button("Copy setup code") {
                            NSPasteboard.general.clearContents()
                            NSPasteboard.general.setString(code, forType: .string)
                        }
                    }
                }
                if controller.running { Button("Stop ZipBot") { controller.stop() } }
                Text("The standard package includes pinned Node and pnpm. First run needs Python and Docker. Local AI can download its own verified Ollama runtime after you approve.").font(.caption).foregroundStyle(.secondary)
                HStack(spacing: 12) {
                    Link("Python", destination: URL(string: "https://www.python.org/downloads/macos/")!)
                    Link("Node.js", destination: URL(string: "https://nodejs.org/")!)
                    Link("pnpm", destination: URL(string: "https://pnpm.io/installation")!)
                    Link("Docker", destination: URL(string: "https://docs.docker.com/get-docker/")!)
                    Link("Ollama", destination: URL(string: "https://ollama.com/download")!)
                }.font(.caption)
            }
            .padding(24)
        }
    }
}
