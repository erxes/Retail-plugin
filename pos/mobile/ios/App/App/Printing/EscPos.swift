import Foundation

/// ESC/POS: what receipt printers understand. Only what every one of them does.
enum EscPos {
    /// Forgets what an earlier receipt set.
    static let start = Data([0x1B, 0x40])

    /// Feeds the last row past the cutter, or to where a hand tears the paper, and cuts it.
    static let end = Data([0x1B, 0x64, 4, 0x1D, 0x56, 0x42, 0])

    /// Rows sent at a time: what the smallest printers keep.
    static let bandRows = 128

    /// Fills the picture a printer still waits for the rest of, when a receipt broke off in the middle of
    /// it: it would take the next receipt for that rest. A printer that waits for nothing ignores it.
    static let filler = Data(count: bandRows * 72)
}

/// A strip of paper `width` dots wide, drawn from the top as pictures are added below each other. White
/// rows wait until something is drawn under them, so the white at a page's end is never printed.
struct Strip {
    /// What the printer is sent: `GS v 0`, a picture of one bit a dot, a band at a time.
    private(set) var bands: [Data] = []

    private let width: Int
    private let rowBytes: Int
    private var whiteRows = 0

    init(width: Int) {
        self.width = width
        rowBytes = (width + 7) / 8
    }

    /// Adds whole rows of greys, a byte to a dot.
    mutating func add(_ greys: [UInt8]) {
        let rows = greys.count / width
        var dots = Data(count: rows * rowBytes)

        for (at, grey) in greys.enumerated() where Self.isDark(grey) {
            dots[at / width * rowBytes + at % width / 8] |= 0x80 >> (at % width % 8)
        }

        let drawnRows = ((dots.lastIndex { $0 != 0 } ?? -1) + rowBytes) / rowBytes

        if drawnRows > 0 {
            raster(Data(count: whiteRows * rowBytes))
            raster(dots.prefix(drawnRows * rowBytes))
            whiteRows = 0
        }
        whiteRows += rows - drawnRows
    }

    /// The page ends: what follows is drawn right under its last dot.
    mutating func endPage() {
        whiteRows = 0
    }

    private mutating func raster(_ dots: Data) {
        let most = EscPos.bandRows * rowBytes

        for from in stride(from: 0, to: dots.count, by: most) {
            let band = dots.dropFirst(from).prefix(most)
            let sizes = [rowBytes, band.count / rowBytes].flatMap { [UInt8($0 & 0xFF), UInt8($0 >> 8)] }

            bands.append(Data([0x1D, 0x76, 0x30, 0] + sizes) + band)
        }
    }

    /// Whether a dot is burnt: when half of it is covered, as paper has no greys. Asking for more breaks the
    /// thin strokes of small letters, and for less closes the holes of a small ө.
    private static func isDark(_ grey: UInt8) -> Bool {
        grey < 128
    }
}
