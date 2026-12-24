import Foundation

/// A receipt printer on the store's own network, by the id the till remembers it under: `tcp:<host>:<port>`.
struct Printer: Hashable {
    let host: String
    let port: UInt16

    /// Nil for any other: an iPad prints on no Bluetooth or USB one.
    init?(id: String) {
        guard let parts = id.wholeMatch(of: #/tcp:(.+):(\d{1,5})/#), let port = UInt16(parts.2), port > 0 else {
            return nil
        }

        host = String(parts.1)
        self.port = port
    }
}

/// Why nothing was printed: `PrintProblem` in pos/ui/src/device/tillApp.ts, which says it to the cashier.
enum PrintProblem: String, Error {
    case noPrinter = "no-printer"
    case noPermission = "no-permission"
    case unreachable
    case failed
}
