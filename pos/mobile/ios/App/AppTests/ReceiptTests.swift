import XCTest
@testable import App

final class ReceiptTests: XCTestCase {
    private func printed(_ pdf: Data, dots: Int) throws -> Data {
        try receipt(from: pdf, dots: dots).reduce(Data(), +)
    }

    /// 16 white rows, then 8 with the dots 8 to 39 black, and no more, whatever the paper.
    private func assertPrintsABox(paper: Int, rowBytes: Int) throws {
        let dots = dotsOf(paper: paper)
        let white = Data(count: rowBytes * 16)
        let black = Data((0..<rowBytes).map { (1...4).contains($0) ? 0xFF : 0 })
        let picture = [Data([0x1D, 0x76, 0x30, 0, UInt8(rowBytes), 0, 24, 0]), white] + Array(repeating: black, count: 8)
        let whole = [Data([0x1B, 0x40])] + picture + [Data([0x1B, 0x64, 4, 0x1D, 0x56, 0x42, 0])]

        XCTAssertEqual(dots, rowBytes * 8)
        XCTAssertEqual(
            try printed(pdf(dots: dots, (300, [Box(x: 8...39, y: 16...23)])), dots: dots),
            whole.reduce(Data(), +)
        )
    }

    func testSendsAPictureAsWideAsThePaperAndCutsIt() throws {
        try assertPrintsABox(paper: 80, rowBytes: 72)
        try assertPrintsABox(paper: 58, rowBytes: 48)
    }

    func testGoesOnOverPagesAsOneStrip() throws {
        // A metre of paper, drawn to its end, and what did not fit on it.
        let pages = pdf(
            dots: 576,
            (2_880, [Box(x: 0...99, y: 0...9), Box(x: 0...99, y: 8_000...8_009)]),
            (2_880, [Box(x: 200...299, y: 0...9)])
        )
        let rows = try Paper(printed(pages, dots: 576)).rows

        XCTAssertEqual(rows.count, 8_020)
        XCTAssertEqual(rows.indices.filter { rows[$0] == 0...99 }, Array(0...9) + Array(8_000...8_009))
        XCTAssertEqual(rows.indices.filter { rows[$0] == 200...299 }, Array(8_010...8_019))
    }

    @MainActor
    func testPrintsThePagesPrintViewAtItsRealSize() async throws {
        let till = try TillPage()

        try await till.open(
            """
            <style>
              @page { margin: 0 } body { margin: 0 } .print { display: none }
              @media print {
                .screen { display: none }
                .print { display: block; height: 10mm; background: #000; print-color-adjust: exact }
              }
            </style>
            <p class="screen">Дэлгэц</p><div class="print" style="width: 20mm"></div>
            """
        )

        for dots in [576, 384] {
            let paper = try Paper(printed(till.page.receiptPdf(dots: dots), dots: dots))

            // 8 dots to a millimetre, give or take one at the edges.
            XCTAssertEqual(paper.width, dots)
            XCTAssertEqual(Double(paper.rows.count), 80, accuracy: 1)
            for row in paper.rows.compactMap(\.self) { XCTAssertEqual(Double(row.upperBound), 160, accuracy: 1) }
        }
    }
}
