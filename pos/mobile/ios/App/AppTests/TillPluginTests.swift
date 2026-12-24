import XCTest
@testable import App

/// The calls of `plugin.ts` in pos/ui/src/device, made from a page.
@MainActor
final class TillPluginTests: XCTestCase {
    func testKeepsTheHubsDatabase() async throws {
        let till = try TillPage()
        let given = #"JSON.stringify([1766555000123, 'Өргөө "сүү"', null])"#

        try await till.open()

        let opened = try await till.call("open")
        let same = try await till.run(
            """
            const params = \(given)
            const { rows } = await Capacitor.Plugins.Till.query({ sql: 'SELECT ?, ?, ?', params })

            return rows === `[${params}]` ? 'same' : rows
            """
        )
        let unknown = try await till.call("query", "{ sql: 'SELECT * FROM nowhere', params: '[]' }")

        XCTAssertEqual(opened, "{}")
        XCTAssertEqual(same, "same")
        XCTAssertEqual(unknown, "no such table: nowhere")
    }

    func testNamesTheDeviceAndTheApp() async throws {
        let till = try TillPage()
        let version = try XCTUnwrap(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String)

        try await till.open()

        let about = try await till.run(
            "const { model, version } = await Capacitor.Plugins.Till.info(); return `${model} ${version}`"
        )

        XCTAssertEqual(about, "iPad \(version)")
    }

    /// The till calls before its page is whole, also when it is loaded again after a sign-out.
    func testAnswersEachPagesFirstCall() async throws {
        let till = try TillPage()

        for _ in 0..<40 {
            try await till.open("<script>first = Capacitor.Plugins.Till.info()</script>")

            let model = try await till.run("return (await first).model")

            XCTAssertEqual(model, "iPad")
        }
    }

    func testPrintsThePageOnAPrinterOfTheNetwork() async throws {
        let till = try TillPage()
        let counter = try await StandInPrinter()

        try await till.open(
            """
            <style>
              @page { margin: 0 } body { margin: 0 } .receipt { display: none }
              @media print {
                p { display: none }
                .receipt { display: block; height: 10mm; background: #000; print-color-adjust: exact }
              }
            </style>
            <p>Борлуулалт</p><div class="receipt"></div>
            """
        )

        async let taken = counter.takeOne()
        let answer = try await till.call("print", "{ printer: '\(counter.id)', paper: 58 }")
        let paper = try await Paper(taken)

        XCTAssertEqual(answer, #"{"problem":null}"#)
        XCTAssertEqual(paper.width, 384)
        XCTAssertEqual(Double(paper.rows.count), 80, accuracy: 1)
    }

    func testSaysWhyNothingWasPrinted() async throws {
        let till = try TillPage()

        try await till.open()

        let answer = try await till.call("print", "{ printer: 'lpt:1', paper: 80 }")

        XCTAssertEqual(answer, #"{"problem":"no-printer"}"#)
    }

    func testKeepsTheScreenOn() throws {
        XCTAssertTrue(UIApplication.shared.isIdleTimerDisabled)
    }
}
