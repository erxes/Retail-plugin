import Foundation
import Network

/// A printer on the network, played by a socket on the iPad itself.
final class StandInPrinter {
    private let listener: NWListener
    private let queue = DispatchQueue(label: "stand-in printer")
    private let called: AsyncStream<NWConnection>

    var port: UInt16 { listener.port?.rawValue ?? 0 }
    var id: String { "tcp:127.0.0.1:\(port)" }

    /// Listens on `port`, or on any that is free.
    init(port: UInt16 = 0) async throws {
        let parameters = NWParameters.tcp

        parameters.allowLocalEndpointReuse = true
        listener = try NWListener(using: parameters, on: NWEndpoint.Port(integerLiteral: port))

        let (called, call) = AsyncStream<NWConnection>.makeStream()

        self.called = called
        listener.newConnectionHandler = { call.yield($0) }
        listener.start(queue: queue)
        while listener.state != .ready { try await Task.sleep(for: .milliseconds(10)) }
    }

    func switchOff() async throws {
        listener.cancel()
        while listener.state != .cancelled { try await Task.sleep(for: .milliseconds(10)) }
    }

    /// Takes one receipt whole.
    func takeOne() async throws -> Data {
        let sender = await answer()
        var sent = Data()
        var isEnd = false

        defer { sender.cancel() }

        while !isEnd {
            let more: Data

            (more, isEnd) = try await read(sender, atLeast: 1)
            sent += more
        }

        return sent
    }

    /// Goes away in the middle of a receipt, after so many bytes of it.
    func breakOff(after bytes: Int) async throws {
        let sender = await answer()

        _ = try await read(sender, atLeast: bytes)
        sender.forceCancel()
    }

    private func answer() async -> NWConnection {
        var calls = called.makeAsyncIterator()

        guard let sender = await calls.next() else { preconditionFailure("Nobody called the printer") }

        sender.start(queue: queue)

        return sender
    }

    /// What came next, and whether it was the last.
    private func read(_ sender: NWConnection, atLeast: Int) async throws -> (Data, isEnd: Bool) {
        try await withCheckedThrowingContinuation { answered in
            sender.receive(minimumIncompleteLength: atLeast, maximumLength: 65_536) { data, _, isEnd, error in
                if let error { answered.resume(throwing: error) } else { answered.resume(returning: (data ?? Data(), isEnd)) }
            }
        }
    }
}
