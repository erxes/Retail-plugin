import Network
import UIKit

/// An open way to a printer on the store's own network, for one receipt.
final class NetworkPrinter {
    private static let connectSeconds = 4.0
    /// Longer than any printer needs for a band: past it, it is out of paper, or gone.
    private static let writeSeconds = 15.0
    private static let finishSeconds = 5.0
    private static let lookSeconds = 0.05

    private let queue = DispatchQueue(label: "printer")
    private let connection: NWConnection

    init(_ printer: Printer) {
        let port = NWEndpoint.Port(integerLiteral: printer.port)

        connection = NWConnection(host: NWEndpoint.Host(printer.host), port: port, using: .tcp)
    }

    /**
     Calls the printer. The first time, iPadOS asks the cashier whether the app may use the store's network,
     and the app is not active meanwhile: that time is not the printer's.
     */
    func connect() async throws {
        var left = Self.connectSeconds

        connection.start(queue: queue)

        while connection.state != .ready {
            if case .failed(let error) = connection.state { throw error }
            if case .waiting(let error) = connection.state, !isRefused { throw error }
            if left <= 0 { throw isRefused ? PrintProblem.noPermission : PrintProblem.unreachable }

            try await Task.sleep(for: .seconds(Self.lookSeconds))
            if await UIApplication.shared.applicationState == .active { left -= Self.lookSeconds }
        }
    }

    /// Whether iPadOS keeps the app off the store's network.
    private var isRefused: Bool {
        connection.currentPath?.unsatisfiedReason == .localNetworkDenied
    }

    func write(_ bytes: Data) async throws {
        try await within(Self.writeSeconds) { done in
            connection.send(content: bytes, completion: .contentProcessed(done))
        }
    }

    /// Ends our side and waits for the printer to end its own, reading what it says of itself: closing at
    /// once would lose a receipt's end.
    func finish() async throws {
        connection.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .idempotent)
        try await within(Self.finishSeconds, readToEnd)
    }

    func close() {
        connection.cancel()
    }

    private func readToEnd(_ done: @escaping @Sendable (NWError?) -> Void) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1_024) { _, _, isEnd, error in
            if isEnd || error != nil { done(error) } else { self.readToEnd(done) }
        }
    }

    /// Waits for what the connection answers once, for so long at most. A printer out of paper takes no more
    /// and says nothing: what waits for it only ends when its connection does.
    private func within(
        _ seconds: Double,
        _ work: (@escaping @Sendable (NWError?) -> Void) -> Void
    ) async throws {
        let alarm = DispatchWorkItem { [connection] in connection.forceCancel() }

        queue.asyncAfter(deadline: .now() + seconds, execute: alarm)
        defer { alarm.cancel() }

        try await withCheckedThrowingContinuation { (answered: CheckedContinuation<Void, any Error>) in
            work { error in
                if let error { answered.resume(throwing: error) } else { answered.resume() }
            }
        }
    }
}
