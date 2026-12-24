import UIKit
import WebKit

/// Dots to an inch on receipt printers: 8 to a millimetre.
private let dotsPerInch = 203.0

/// WebKit prints 90 of a page's pixels to an inch where there are 96, so a page is laid out on paper as much
/// larger, and drawn as much smaller: a millimetre is then one. A PDF has 72 points to an inch.
private let pointsPerInch = 72.0 * 96 / 90

/// A metre of paper; a longer receipt goes on over further pages.
private let pageInches = 40.0

/// The width a printer draws on its paper, in dots: 72 mm of an 80 mm roll, 48 mm of a 58 mm one.
func dotsOf(paper: Int) -> Int {
    paper == 58 ? 384 : 576
}

extension WKWebView {
    /// The page's print view as a PDF, as wide as the paper.
    func receiptPdf(dots: Int) -> Data {
        let paper = Paper(width: Double(dots) / dotsPerInch * pointsPerInch, height: pageInches * pointsPerInch)

        paper.addPrintFormatter(viewPrintFormatter(), startingAtPageAt: 0)

        return UIGraphicsPDFRenderer(bounds: paper.paperRect).pdfData { drawing in
            for page in 0..<paper.numberOfPages {
                drawing.beginPage()
                paper.drawPage(at: page, in: paper.paperRect)
            }
        }
    }
}

/// Paper the print view may fill to its edges.
private final class Paper: UIPrintPageRenderer {
    private let size: CGSize

    init(width: Double, height: Double) {
        size = CGSize(width: width, height: height)
        super.init()
    }

    override var paperRect: CGRect { CGRect(origin: .zero, size: size) }
    override var printableRect: CGRect { paperRect }
}

/// The PDF's pages drawn under each other for a receipt printer, a band at a time, and the paper cut.
func receipt(from pdf: Data, dots: Int) throws -> [Data] {
    guard let document = CGDataProvider(data: pdf as CFData).flatMap({ CGPDFDocument($0) }) else {
        throw PrintProblem.failed
    }

    var strip = Strip(width: dots)

    for number in 0..<document.numberOfPages {
        guard let page = document.page(at: number + 1) else { throw PrintProblem.failed }

        strip.add(try greys(of: page, dots: dots))
        strip.endPage()
    }

    return [EscPos.start] + strip.bands + [EscPos.end]
}

/// The page's dots from its top left, a byte of grey to each: `dots` to its width.
private func greys(of page: CGPDFPage, dots: Int) throws -> [UInt8] {
    let size = page.getBoxRect(.mediaBox).size
    let scale = Double(dots) / size.width
    let height = size.height * scale
    let rows = Int(height.rounded(.up))
    var greys = [UInt8](repeating: 0xFF, count: rows * dots)

    try greys.withUnsafeMutableBytes { bytes in
        guard
            let drawing = CGContext(
                data: bytes.baseAddress,
                width: dots,
                height: rows,
                bitsPerComponent: 8,
                bytesPerRow: dots,
                space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue
            )
        else { throw PrintProblem.failed }

        // A PDF counts from its bottom: its top goes on the first row.
        drawing.translateBy(x: 0, y: Double(rows) - height)
        drawing.scaleBy(x: scale, y: scale)
        drawing.drawPDFPage(page)
    }

    return greys
}
