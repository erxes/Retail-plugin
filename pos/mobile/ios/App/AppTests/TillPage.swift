import WebKit
import XCTest
@testable import App

/// The app with a page of the test's own in the till's place.
@MainActor
struct TillPage {
    let page: WKWebView

    init() throws {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let screens = scenes.flatMap(\.windows).compactMap(\.rootViewController).flatMap(Self.whole)

        page = try XCTUnwrap(screens.lazy.compactMap { ($0 as? TillViewController)?.webView }.first)
    }

    private static func whole(_ screen: UIViewController) -> [UIViewController] {
        [screen] + screen.children.flatMap(whole)
    }

    /// Loads a page under a name of its own, so the last one is not taken for it.
    func open(_ body: String = "") async throws {
        let name = UUID().uuidString
        // A simulator that just started takes long over its first page.
        let end = Date() + 90

        page.loadHTMLString("<title>\(name)</title>\(body)", baseURL: URL(string: "capacitor://localhost/\(name)"))

        while page.isLoading || page.title != name {
            if Date() > end { throw URLError(.timedOut) }

            try await Task.sleep(for: .milliseconds(20))
        }
    }

    /// Runs a script's body in the page, and gives the text it returns.
    func run(_ script: String) async throws -> String? {
        try await page.callAsyncJavaScript(script, contentWorld: .page) as? String
    }

    /// Calls the app as the till does, and gives its answer as JSON, or the error's words.
    func call(_ method: String, _ options: String = "{}") async throws -> String? {
        try await run(
            """
            return Capacitor.Plugins.Till.\(method)(\(options)).then(
              (given) => JSON.stringify(given ?? {}),
              (error) => error.message,
            )
            """
        )
    }
}
