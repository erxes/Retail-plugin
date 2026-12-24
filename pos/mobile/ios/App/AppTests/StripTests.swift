import XCTest
@testable import App

final class StripTests: XCTestCase {
    private var strip = Strip(width: 16)

    /// Rows of 16 dots, `#` a black one.
    private func rows(_ rows: String...) -> [UInt8] {
        rows.flatMap { $0.padding(toLength: 16, withPad: " ", startingAt: 0).map { $0 == "#" ? 0 : 255 } }
    }

    func testDrawsOneBitADot() {
        strip.add(rows("#", " #      #", "               #"))

        // GS v 0, two bytes to a row, three rows.
        XCTAssertEqual(
            strip.bands,
            [Data([0x1D, 0x76, 0x30, 0, 2, 0, 3, 0, 0x80, 0, 0x40, 0x80, 0, 0x01])]
        )
    }

    func testPrintsWhiteOnlyBetweenWhatIsDrawn() {
        strip.add(rows("#", ""))
        strip.add(rows("", "#", ""))
        strip.add(rows("", ""))
        strip.endPage()
        strip.add(rows("#"))

        XCTAssertEqual(
            strip.bands,
            [
                Data([0x1D, 0x76, 0x30, 0, 2, 0, 1, 0, 0x80, 0]),
                Data([0x1D, 0x76, 0x30, 0, 2, 0, 1, 0, 0, 0]),
                Data([0x1D, 0x76, 0x30, 0, 2, 0, 2, 0, 0, 0, 0x80, 0]),
                Data([0x1D, 0x76, 0x30, 0, 2, 0, 1, 0, 0x80, 0])
            ]
        )
    }

    func testSendsNoMoreThanASmallPrinterKeeps() {
        strip.add([UInt8](repeating: 0, count: 16 * 300))

        XCTAssertEqual(strip.bands.map { Int($0[6]) + Int($0[7]) << 8 }, [128, 128, 44])
        XCTAssertEqual(strip.bands.map(\.count), [8 + 256, 8 + 256, 8 + 88])
    }

    func testBurnsADotWhenHalfOfItIsCovered() {
        strip.add([0, 120, 135, 255] + [UInt8](repeating: 255, count: 12))

        XCTAssertEqual(strip.bands.first?[8], 0xC0)
    }
}
