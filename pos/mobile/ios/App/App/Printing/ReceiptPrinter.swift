import Foundation

/**
 Prints receipts on the printers the till names, one at a time. Each one gets a connection of its own, so
 several tills can share a printer.
 */
@MainActor
final class ReceiptPrinter {
    private static let restSeconds = 0.7

    /// The printers whose last receipt did not get through, most often as the paper ran out.
    private var brokenOff: Set<Printer> = []

    /// Sends a receipt's bands; `sent` hears when the last of it left the till.
    func print(_ receipt: [Data], on printer: Printer, sent: () -> Void) async throws {
        let link = try await connect(printer)

        defer { link.close() }

        if brokenOff.contains(printer) { try await link.write(EscPos.filler) }
        brokenOff.insert(printer)
        for band in receipt { try await link.write(band) }
        brokenOff.remove(printer)
        sent()
        // The receipt is out: how its connection ends changes nothing.
        try? await link.finish()
    }

    /// A sleeping printer often wakes on a call it does not answer, so each one gets a second.
    private func connect(_ printer: Printer) async throws -> NetworkPrinter {
        do {
            return try await call(printer)
        } catch where error as? PrintProblem != .noPermission {
            try await Task.sleep(for: .seconds(Self.restSeconds))
        }

        do {
            return try await call(printer)
        } catch {
            throw error as? PrintProblem ?? .unreachable
        }
    }

    private func call(_ printer: Printer) async throws -> NetworkPrinter {
        let link = NetworkPrinter(printer)

        do {
            try await link.connect()

            return link
        } catch {
            link.close()
            throw error
        }
    }
}
