import XCTest
@testable import App

@MainActor
final class ReceiptPrinterTests: XCTestCase {
    private let printer = ReceiptPrinter()

    private func bands(rows: Int) throws -> [Data] {
        try receipt(from: pdf(dots: 576, (2_880, [Box(x: 0...99, y: 0...(rows - 1))])), dots: 576)
    }

    private func print(_ bands: [Data], on id: String, sent: () -> Void = {}) async throws {
        try await printer.print(bands, on: XCTUnwrap(Printer(id: id)), sent: sent)
    }

    func testSendsTheWholeReceiptAndSaysSo() async throws {
        let counter = try await StandInPrinter()
        var isSent = false

        async let taken = counter.takeOne()
        try await print(bands(rows: 10), on: counter.id) { isSent = true }

        let paper = try await Paper(taken)

        XCTAssertEqual(paper.rows, Array(repeating: 0...99, count: 10))
        XCTAssertEqual(paper.ignored, 0)
        XCTAssertTrue(isSent)
    }

    func testCallsASleepingPrinterTwice() async throws {
        let asleep = try await StandInPrinter()
        let (id, port) = (asleep.id, asleep.port)

        try await asleep.switchOff()

        // It refuses the first call, and answers the next.
        async let taken = {
            try await Task.sleep(for: .milliseconds(300))

            return try await StandInPrinter(port: port).takeOne()
        }()

        try await print(bands(rows: 10), on: id)

        let paper = try await Paper(taken)

        XCTAssertEqual(paper.rows.count, 10)
    }

    func testFillsThePictureAReceiptBrokeOffIn() async throws {
        let counter = try await StandInPrinter()

        async let gone: Void = counter.breakOff(after: 1_000)
        var isSent = false

        do {
            try await print(bands(rows: 8_000), on: counter.id) { isSent = true }
            XCTFail("The printer went away and nobody noticed")
        } catch {
            XCTAssertFalse(isSent)
        }
        try await gone

        // What it still waits for is less than the largest picture sent, and is filled before the next receipt.
        async let taken = counter.takeOne()
        try await print(bands(rows: 10), on: counter.id)

        let paper = try await Paper(taken)

        XCTAssertEqual(paper.ignored, EscPos.bandRows * 72)
        XCTAssertEqual(paper.rows.count, 10)
    }

    func testSaysThatNoPrinterAnswers() async throws {
        let counter = try await StandInPrinter()
        let id = counter.id

        try await counter.switchOff()

        do {
            try await print(bands(rows: 10), on: id) { XCTFail("Nothing was sent") }
            XCTFail("No printer was there")
        } catch {
            XCTAssertEqual(error as? PrintProblem, .unreachable)
        }
    }
}
