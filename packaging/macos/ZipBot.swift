import AppKit
import SwiftUI

@main
struct ZipBotApp: App {
    var body: some Scene {
        WindowGroup("ZipBot") {
            LauncherView()
                .frame(minWidth: 500, idealWidth: 540, minHeight: 490)
        }
        .windowResizability(.contentSize)
    }
}

struct LauncherView: View {
    @State private var status = "Choose how ZipBot should think. No payment card required for local AI."

    var body: some View {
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
            Text("Start here").font(.headline)
            Button {
                launch("Start")
            } label: {
                Label("Run on this Mac", systemImage: "laptopcomputer").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            Text("Private, on-device AI. Setup checks your hardware and asks before any model download.")
                .font(.subheadline).foregroundStyle(.secondary)
            Button {
                launch("Free")
            } label: {
                Label("Use free cloud AI", systemImage: "cloud")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
            Text("Connect your own free provider account after setup. Provider limits and terms apply.")
                .font(.subheadline).foregroundStyle(.secondary)
            Divider()
            HStack {
                Button("Open ZipBot") {
                    if let url = URL(string: "http://localhost:3000") {
                        NSWorkspace.shared.open(url)
                    }
                }
                Button("Stop local storage") { launch("Stop") }
            }
            Text("Open ZipBot after the setup terminal says it is ready. Stop the web session with Control-C first; stopping storage retains your data.")
                .font(.caption).foregroundStyle(.secondary)
            Text(status).font(.caption).foregroundStyle(.secondary)
            HStack(spacing: 12) {
                Link("Python", destination: URL(string: "https://www.python.org/downloads/macos/")!)
                Link("Node.js", destination: URL(string: "https://nodejs.org/")!)
                Link("pnpm", destination: URL(string: "https://pnpm.io/installation")!)
                Link("Docker", destination: URL(string: "https://docs.docker.com/get-docker/")!)
            }
            .font(.caption)
            Spacer(minLength: 0)
        }
        .padding(24)
    }

    private func launch(_ name: String) {
        guard let url = Bundle.main.url(forResource: name, withExtension: "command") else {
            status = "The app bundle is incomplete. Reinstall the verified release."
            return
        }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        p.arguments = ["-a", "Terminal", url.path]
        do {
            try p.run()
            status = "Setup opens in Terminal. Keep that window open while ZipBot runs."
        } catch {
            status = "Couldn't open Terminal. Open the app again and retry."
        }
    }
}
