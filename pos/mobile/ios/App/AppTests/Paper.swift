import UIKit
import XCTest
@testable import App

/// The paper a printer gives for what it was sent; it fails on what a printer would not understand.
struct Paper {
    /// How much came before the receipt that a printer ignores.
    let ignored: Int
    /// Each row's black dots, from the first to the last; nil: a white row.
    private(set) var rows: [ClosedRange<Int>?] = []
    private(set) var width = 0

    init(_ all: Data) throws {
        ignored = try XCTUnwrap(all.firstIndex { $0 != 0 })

        var sent = [UInt8](all.dropFirst(ignored))

        XCTAssertEqual(Data(sent.prefix(EscPos.start.count)), EscPos.start, "It does not start with ESC @")
        XCTAssertEqual(Data(sent.suffix(EscPos.end.count)), EscPos.end, "It does not end with a feed and a cut")
        sent = sent.dropFirst(EscPos.start.count).dropLast(EscPos.end.count)
        while !sent.isEmpty { sent = try readBand(sent) }
    }

    private mutating func readBand(_ sent: [UInt8]) throws -> [UInt8] {
        XCTAssertEqual(Array(sent.prefix(4)), [0x1D, 0x76, 0x30, 0], "No picture")

        let rowBytes = Int(sent[4]) + Int(sent[5]) << 8
        let count = Int(sent[6]) + Int(sent[7]) << 8

        guard rowBytes > 0, sent.count >= 8 + rowBytes * count else { throw PrintProblem.failed }

        width = rowBytes * 8
        for row in 0..<count {
            let start = 8 + row * rowBytes
            let black = (0..<width).filter { sent[start + $0 / 8] & (0x80 >> ($0 % 8)) != 0 }

            rows.append(black.first.map { $0...(black.last ?? $0) })
        }

        return Array(sent.dropFirst(8 + rowBytes * count))
    }
}

/// The dots a black box covers.
struct Box {
    let x: ClosedRange<Int>
    let y: ClosedRange<Int>
}

/// A PDF of pages as wide as `dots`, each so many points high with black boxes on it.
func pdf(dots: Int, _ pages: (height: Double, boxes: [Box])...) -> Data {
    // A PDF rounds its numbers: a quarter dot inside its edges, a box still covers the dots it should.
    func points(_ dots: Double) -> Double { dots * 72 / 203 }

    return UIGraphicsPDFRenderer(bounds: .zero).pdfData { drawing in
        for page in pages {
            let size = CGRect(x: 0, y: 0, width: points(Double(dots)), height: page.height)

            drawing.beginPage(withBounds: size, pageInfo: [:])
            UIColor.black.setFill()
            for box in page.boxes {
                let left = points(Double(box.x.lowerBound) + 0.25), top = points(Double(box.y.lowerBound) + 0.25)
                let right = points(Double(box.x.upperBound) + 0.75), bottom = points(Double(box.y.upperBound) + 0.75)

                drawing.fill(CGRect(x: left, y: top, width: right - left, height: bottom - top))
            }
        }
    }
}
