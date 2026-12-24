import Capacitor
import UIKit

/// What the till's page asks of the iPad: its hub's database and the receipt printer.
@objc(TillPlugin)
final class TillPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TillPlugin"
    let jsName = "Till"
    let pluginMethods = [#selector(open), #selector(query), #selector(info), #selector(printers), #selector(print)]
        .map { CAPPluginMethod($0) }

    // One database and one receipt at a time for the whole app: a page loaded again goes on with what the
    // last one left.
    private static let databaseQueue = DispatchQueue(label: "database")
    private static let database = Database(.applicationSupportDirectory.appending(path: "till/pos.db"))
    @MainActor private static let receiptPrinter = ReceiptPrinter()
    @MainActor private static var printing: Task<Void, Never>?

    @objc func open(_ call: CAPPluginCall) {
        withDatabase(call) { database in
            try database.open()

            return [:]
        }
    }

    @objc func query(_ call: CAPPluginCall) {
        withDatabase(call) { database in
            ["rows": try database.query(call.getString("sql") ?? "", call.getString("params") ?? "[]")]
        }
    }

    /// Runs the calls in the order the page makes them; SQLite's own words are the error.
    private func withDatabase(_ call: CAPPluginCall, _ work: @escaping (Database) throws -> PluginCallResultData) {
        Self.databaseQueue.async {
            do {
                call.resolve(try work(Self.database))
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func info(_ call: CAPPluginCall) {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String

        DispatchQueue.main.async {
            call.resolve(["model": UIDevice.current.model, "version": version ?? ""])
        }
    }

    /// iPadOS tells an app of no printers: one on the network is typed by its address.
    @objc func printers(_ call: CAPPluginCall) {
        call.resolve(["printers": []])
    }

    @objc func print(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let page = bridge?.webView else { return answer(call, .failed) }

            if let id = call.getString("printer") {
                printReceipt(call, page, on: id)
            } else {
                answer(call, await openPrintDialog(on: page))
            }
        }
    }

    /// The page holds its print view on the screen until this call is answered.
    @MainActor private func printReceipt(_ call: CAPPluginCall, _ page: WKWebView, on id: String) {
        let last = Self.printing

        Self.printing = Task {
            await last?.value

            do {
                guard let printer = Printer(id: id) else { throw PrintProblem.noPrinter }

                let dots = dotsOf(paper: call.getInt("paper") ?? 80)
                let bands = try receipt(from: page.receiptPdf(dots: dots), dots: dots)

                try await Self.receiptPrinter.print(bands, on: printer) { answer(call, nil) }
            } catch {
                CAPLog.print("The receipt was not printed: \(error)")
                answer(call, error as? PrintProblem ?? .failed)
            }
        }
    }

    private func answer(_ call: CAPPluginCall, _ problem: PrintProblem?) {
        call.resolve(["problem": problem?.rawValue ?? NSNull()])
    }
}
