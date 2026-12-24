import Foundation
import SQLite3

/// Why the database did not do what it was asked, in SQLite's own words: the hub reads them.
struct DatabaseError: LocalizedError {
    let errorDescription: String?

    init(_ words: String) {
        errorDescription = words
    }
}

/// The hub's SQLite file, over one connection. It is for one thread at a time.
final class Database {
    private static let kept = 64

    private let file: URL
    private var connection: OpaquePointer?

    /// Statements kept ready, and when each was last used: most of a till's are the same few.
    private var ready: [String: (statement: OpaquePointer, used: Int)] = [:]
    private var uses = 0

    init(_ file: URL) {
        self.file = file
    }

    /// Opens the file anew. One left open is closed, which takes back what it had not committed.
    func open() throws {
        close()
        try makeFolder()

        guard sqlite3_open(file.path, &connection) == SQLITE_OK else {
            defer { close() }
            throw failure()
        }
    }

    func close() {
        ready.values.forEach { sqlite3_finalize($0.statement) }
        ready = [:]
        sqlite3_close_v2(connection)
        connection = nil
    }

    /// Runs one statement with a JSON array of values; answers its rows, as JSON arrays of values.
    func query(_ sql: String, _ params: String) throws -> String {
        let statement = try ready.removeValue(forKey: sql)?.statement ?? prepare(sql)

        do {
            try bind(params, to: statement)
            let rows = try rows(of: statement)
            keep(statement, sql)

            return rows
        } catch {
            sqlite3_finalize(statement)
            throw error
        }
    }

    /// No copy of the folder leaves the iPad: restored on another one, it would be this till twice.
    private func makeFolder() throws {
        var folder = file.deletingLastPathComponent()
        var values = URLResourceValues()
        values.isExcludedFromBackup = true

        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try folder.setResourceValues(values)
    }

    private func failure() -> DatabaseError {
        DatabaseError(String(cString: sqlite3_errmsg(connection)))
    }

    private func prepare(_ sql: String) throws -> OpaquePointer {
        guard connection != nil else { throw DatabaseError("The database is not open") }

        var statement: OpaquePointer?

        guard sqlite3_prepare_v2(connection, sql, -1, &statement, nil) == SQLITE_OK else { throw failure() }
        guard let statement else { throw DatabaseError("There is no statement in: \(sql)") }

        return statement
    }

    /// Keeps a statement for its next use, in place of the longest unused one. A pragma may act while it
    /// is prepared, so it is prepared each time.
    private func keep(_ statement: OpaquePointer, _ sql: String) {
        guard sql.range(of: #"^\s*pragma"#, options: [.regularExpression, .caseInsensitive]) == nil else {
            sqlite3_finalize(statement)
            return
        }

        sqlite3_reset(statement)
        sqlite3_clear_bindings(statement)
        uses += 1
        ready[sql] = (statement, uses)

        if ready.count > Self.kept, let oldest = ready.min(by: { $0.value.used < $1.value.used }) {
            ready[oldest.key] = nil
            sqlite3_finalize(oldest.value.statement)
        }
    }

    private func bind(_ params: String, to statement: OpaquePointer) throws {
        guard let values = try JSONSerialization.jsonObject(with: Data(params.utf8)) as? [Any] else {
            throw DatabaseError("The values are not a list")
        }

        for (index, value) in values.enumerated() {
            guard bind(value, at: Int32(index + 1), to: statement) == SQLITE_OK else { throw failure() }
        }
    }

    private func bind(_ value: Any, at index: Int32, to statement: OpaquePointer) -> Int32 {
        switch value {
        case let text as String:
            // SQLite takes a copy of its own (SQLITE_TRANSIENT).
            let copied = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

            return sqlite3_bind_text(statement, index, text, Int32(text.utf8.count), copied)
        case let number as NSNumber:
            if !CFNumberIsFloatType(number), let whole = Int64(exactly: number) {
                return sqlite3_bind_int64(statement, index, whole)
            }

            return sqlite3_bind_double(statement, index, number.doubleValue)
        case is NSNull:
            return sqlite3_bind_null(statement, index)
        default:
            return SQLITE_MISMATCH
        }
    }

    private func rows(of statement: OpaquePointer) throws -> String {
        var rows = JsonRows()

        while true {
            switch sqlite3_step(statement) {
            case SQLITE_ROW: try rows.add(statement)
            case SQLITE_DONE: return rows.text
            default: throw failure()
            }
        }
    }
}

/// Rows written as JSON as they are read: a whole catalog passes through here.
private struct JsonRows {
    private var bytes = Array("[".utf8)

    var text: String { String(decoding: bytes, as: UTF8.self) + "]" }

    /// Adds the row a statement is at.
    mutating func add(_ statement: OpaquePointer) throws {
        bytes += bytes.count == 1 ? "[".utf8 : ",[".utf8

        for column in 0..<sqlite3_column_count(statement) {
            if column > 0 { bytes += ",".utf8 }

            switch sqlite3_column_type(statement, column) {
            case SQLITE_NULL: bytes += "null".utf8
            case SQLITE_INTEGER: bytes += String(sqlite3_column_int64(statement, column)).utf8
            case SQLITE_FLOAT: bytes += real(sqlite3_column_double(statement, column)).utf8
            case SQLITE_TEXT: quote(statement, column)
            default: throw DatabaseError("Column \(column + 1) holds a blob")
            }
        }

        bytes += "]".utf8
    }

    /// JSON has no infinity, but a number past every double is read as it.
    private func real(_ value: Double) -> String {
        value.isInfinite ? (value < 0 ? "-1e999" : "1e999") : String(value)
    }

    private mutating func quote(_ statement: OpaquePointer, _ column: Int32) {
        let start = sqlite3_column_text(statement, column)
        let text = UnsafeBufferPointer(start: start, count: Int(sqlite3_column_bytes(statement, column)))

        bytes.append(UInt8(ascii: "\""))
        for byte in text {
            switch byte {
            case UInt8(ascii: "\""), UInt8(ascii: "\\"):
                bytes.append(UInt8(ascii: "\\"))
                bytes.append(byte)
            case ..<0x20:
                bytes += String(format: "\\u%04x", byte).utf8
            default:
                bytes.append(byte)
            }
        }
        bytes.append(UInt8(ascii: "\""))
    }
}
