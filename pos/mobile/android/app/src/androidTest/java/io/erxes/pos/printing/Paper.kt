package io.erxes.pos.printing

import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import java.io.File

/** The paper a printer gives for what it was sent; it fails on what a printer would not understand. */
class Paper(all: ByteArray) {
    /** How much came before the receipt that a printer ignores. */
    val ignored = all.indexOfFirst { it != 0.toByte() }
    private val sent = all.copyOfRange(ignored, all.size)

    /** Each row's black dots, from the first to the last; null: a white row. */
    val rows = mutableListOf<IntRange?>()
    var width = 0
        private set

    init {
        check(sent.take(START.size) == START.toList()) { "It does not start with ESC @" }
        check(sent.takeLast(END.size) == END.toList()) { "It does not end with a feed and a cut" }

        var at = START.size

        while (at < sent.size - END.size) at = readBand(at)
    }

    private fun byte(at: Int) = sent[at].toInt() and 0xFF

    private fun readBand(at: Int): Int {
        check(sent.slice(at until at + 4) == listOf<Byte>(0x1D, 0x76, 0x30, 0)) { "No picture at $at" }

        val rowBytes = byte(at + 4) + (byte(at + 5) shl 8)
        val count = byte(at + 6) + (byte(at + 7) shl 8)

        width = rowBytes * 8
        repeat(count) { row ->
            val start = at + 8 + row * rowBytes
            val black = (0 until width).filter { byte(start + it / 8) and (0x80 shr it % 8) != 0 }

            rows += if (black.isEmpty()) null else black.first()..black.last()
        }

        return at + 8 + count * rowBytes
    }
}

/** The dots a black box covers. */
class Box(val x: IntRange, val y: IntRange)

/** Writes a PDF of pages as wide as `dots`, each so many points high with black boxes on it. */
fun File.writePages(dots: Int, vararg pages: Pair<Int, List<Box>>): File {
    val document = PdfDocument()
    val black = Paint().apply { color = Color.BLACK }

    // A PDF rounds its numbers: a quarter dot inside its edges, a box still covers the dots it should.
    fun points(dots: Float) = dots * 72 / 203

    pages.forEachIndexed { index, (height, boxes) ->
        val page = document.startPage(PdfDocument.PageInfo.Builder(dots * 72 / 203, height, index + 1).create())

        boxes.forEach {
            page.canvas.drawRect(
                points(it.x.first + 0.25f),
                points(it.y.first + 0.25f),
                points(it.x.last + 0.75f),
                points(it.y.last + 0.75f),
                black,
            )
        }
        document.finishPage(page)
    }
    outputStream().use(document::writeTo)
    document.close()

    return this
}
