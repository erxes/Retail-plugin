package io.erxes.pos.printing

// ESC/POS: what receipt printers understand. Only what every one of them does.

/** Forgets what an earlier receipt set. */
val START = byteArrayOf(0x1B, 0x40)

/** Feeds the last row past the cutter, or to where a hand tears the paper, and cuts it. */
val END = byteArrayOf(0x1B, 0x64, 4, 0x1D, 0x56, 0x42, 0)

/** Rows sent at a time: what the smallest printers keep. */
const val BAND_ROWS = 128

/**
 * Fills the picture a printer still waits for the rest of, when a receipt broke off in the middle of
 * it: it would take the next receipt for that rest. A printer that waits for nothing ignores it.
 */
val FILLER = ByteArray(BAND_ROWS * 72)

/**
 * A strip of paper `width` dots wide, drawn from the top as pictures are added below each other. White
 * rows wait until something is drawn under them, so the white at a page's end is never printed.
 */
class Strip(private val width: Int, private val write: (ByteArray) -> Unit) {
    private val rowBytes = (width + 7) / 8
    private var whiteRows = 0

    /** Adds whole rows of colours, as `Bitmap.getPixels` gives them. */
    fun add(pixels: IntArray) {
        val rows = pixels.size / width
        val dots = ByteArray(rows * rowBytes)

        for (at in pixels.indices) {
            if (!isDark(pixels[at])) continue

            val byte = at / width * rowBytes + at % width / 8
            dots[byte] = (dots[byte].toInt() or (0x80 shr (at % width % 8))).toByte()
        }

        val drawnRows = (dots.indexOfLast { it != NOTHING } + rowBytes) / rowBytes

        if (drawnRows > 0) {
            raster(ByteArray(whiteRows * rowBytes))
            raster(dots.copyOf(drawnRows * rowBytes))
            whiteRows = 0
        }
        whiteRows += rows - drawnRows
    }

    /** The page ends: what follows is drawn right under its last dot. */
    fun endPage() {
        whiteRows = 0
    }

    /** GS v 0: a picture of one bit a dot, in bands. */
    private fun raster(dots: ByteArray) {
        for (from in dots.indices step BAND_ROWS * rowBytes) {
            val band = dots.copyOfRange(from, minOf(from + BAND_ROWS * rowBytes, dots.size))
            val rows = band.size / rowBytes

            write(byteArrayOf(0x1D, 0x76, 0x30, 0, low(rowBytes), high(rowBytes), low(rows), high(rows)) + band)
        }
    }

    private companion object {
        const val NOTHING: Byte = 0

        fun low(number: Int) = number.toByte()

        fun high(number: Int) = (number shr 8).toByte()

        /**
         * Whether a dot is burnt: when half of it is covered, as paper has no greys. Asking for more
         * breaks the thin strokes of small letters, and for less closes the holes of a small ө.
         */
        fun isDark(color: Int): Boolean {
            val light = (color shr 16 and 0xFF) * 299 + (color shr 8 and 0xFF) * 587 + (color and 0xFF) * 114

            return light < 128_000
        }
    }
}
