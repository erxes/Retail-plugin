import XCTest
@testable import App

/// The hub's database, asked and answering in JSON as the till's page does it.
final class DatabaseTests: XCTestCase {
    private let folder = URL.temporaryDirectory.appending(path: "database-test")
    private lazy var database = Database(folder.appending(path: "pos.db"))

    override func setUpWithError() throws {
        try? FileManager.default.removeItem(at: folder)
        try database.open()
        try query("CREATE TABLE goods (id TEXT PRIMARY KEY, price INTEGER, weight REAL)")
    }

    override func tearDownWithError() throws {
        database.close()
        try FileManager.default.removeItem(at: folder)
    }

    @discardableResult
    private func query(_ sql: String, _ params: String = "[]") throws -> String {
        try database.query(sql, params)
    }

    private func failure(_ sql: String, _ params: String = "[]") -> String? {
        do {
            return "No failure: \(try query(sql, params))"
        } catch {
            return error.localizedDescription
        }
    }

    func testAnswersEveryKindOfValueAsItWasGiven() throws {
        let given = #"[1766555000123,-7,0.1,"Өргөө \"сүү\" 1л \\ 4,500₮\u000a\u0009\u0001",null]"#

        XCTAssertEqual(try query("SELECT ?, ?, ?, ?, ?", given), "[\(given)]")
    }

    func testKeepsWholeNumbersWholeAndNumbersNumbers() throws {
        for whole in ["0", "5", "2147483648", "9007199254740991", "-9007199254740991"] {
            XCTAssertEqual(try query("SELECT typeof(?1), ?1", "[\(whole)]"), #"[["integer",\#(whole)]]"#)
        }

        XCTAssertEqual(try query("SELECT typeof(?1), ?1", "[4500.5]"), #"[["real",4500.5]]"#)
        XCTAssertEqual(try query("SELECT typeof(?1), ?1", #"["5"]"#), #"[["text","5"]]"#)
    }

    func testReadsNumbersPastEveryDoubleAsInfinite() throws {
        XCTAssertEqual(try query("SELECT 9e999, -9e999"), "[[1e999,-1e999]]")
    }

    func testFailsInSqlitesOwnWordsAndGoesOn() throws {
        let add = "INSERT INTO goods (id, price) VALUES (?, ?)"

        try query(add, #"["milk",4500]"#)

        XCTAssertEqual(failure(add, #"["milk",4600]"#), "UNIQUE constraint failed: goods.id")
        XCTAssertEqual(failure("SELECT * FROM nowhere"), "no such table: nowhere")

        try query(add, #"["bread",2800]"#)
        XCTAssertEqual(try query("SELECT count(*) FROM goods"), "[[2]]")
    }

    func testGivesUpATransactionLeftOpenWhenOpenedAgain() throws {
        try query("INSERT INTO goods (id) VALUES ('milk')")
        try query("BEGIN IMMEDIATE")
        try query("INSERT INTO goods (id) VALUES ('bread')")

        try database.open()

        XCTAssertEqual(try query("SELECT id FROM goods"), #"[["milk"]]"#)
        try query("BEGIN IMMEDIATE")
        try query("INSERT INTO goods (id) VALUES ('flour')")
        try query("COMMIT")
        XCTAssertEqual(try query("SELECT count(*) FROM goods"), "[[2]]")
    }

    func testBringsTheStockOfThirteenThousandGoods() throws {
        try query("BEGIN")
        for first in stride(from: 0, to: 13_000, by: 500) {
            let goods = (first..<first + 500).map { #""product-\#($0)",\#($0 * 100_000),\#(Double($0) / 4)"# }
            let places = Array(repeating: "(?, ?, ?)", count: 500).joined(separator: ", ")

            try query("INSERT INTO goods VALUES \(places)", "[\(goods.joined(separator: ","))]")
        }
        try query("COMMIT")

        let stock = try query("SELECT id, price, weight FROM goods ORDER BY price")

        XCTAssertEqual(stock.components(separatedBy: "],[").count, 13_000)
        XCTAssertTrue(stock.hasSuffix(#",["product-12999",1299900000,3249.75]]"#))
    }

    func testRunsAStatementAgainAsTheTablesAreNow() throws {
        try query("INSERT INTO goods (id) VALUES ('milk')")
        XCTAssertEqual(try query("SELECT * FROM goods"), #"[["milk",null,null]]"#)

        try query("ALTER TABLE goods ADD COLUMN box INTEGER DEFAULT 12")
        // More statements than the database keeps ready.
        for number in 0..<200 {
            XCTAssertEqual(try query("SELECT \(number)"), "[[\(number)]]")
        }

        XCTAssertEqual(try query("SELECT * FROM goods"), #"[["milk",null,null,12]]"#)
    }

    func testRunsAPragmaEachTimeItIsAsked() throws {
        for state in ["on", "off", "on"] {
            try query("PRAGMA foreign_keys = \(state)")
        }

        XCTAssertEqual(try query("PRAGMA foreign_keys"), "[[1]]")
    }

    func testSaysWhenItIsNotOpen() {
        database.close()

        XCTAssertEqual(failure("SELECT 1"), "The database is not open")
    }

    func testStaysOutOfTheIpadsBackups() throws {
        let kept = try folder.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup

        XCTAssertEqual(kept, true)
    }
}
