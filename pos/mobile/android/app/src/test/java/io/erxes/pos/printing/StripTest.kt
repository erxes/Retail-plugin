package io.erxes.pos.printing

import java.io.ByteArrayOutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

private const val BLACK = 0xFF000000.toInt()
private const val WHITE = 0xFFFFFFFF.toInt()

class StripTest {
    private val paper = ByteArrayOutputStream()
    private val strip = Strip(16, paper::write)

    /** Rows of 16 dots, `#` a black one. */
    private fun rows(vararg rows: String) =
        rows.flatMap { row -> row.padEnd(16).map { if (it == '#') BLACK else WHITE } }.toIntArray()

    private fun bytes(vararg values: Int) = ByteArray(values.size) { values[it].toByte() }

    @Test
    fun drawsOneBitADot() {
        strip.add(rows("#", " #      #", "               #"))

        // GS v 0, two bytes to a row, three rows.
        assertArrayEquals(
            bytes(0x1D, 0x76, 0x30, 0, 2, 0, 3, 0, 0x80, 0, 0x40, 0x80, 0, 0x01),
            paper.toByteArray(),
        )
    }

    @Test
    fun printsWhiteOnlyBetweenWhatIsDrawn() {
        strip.add(rows("#", ""))
        strip.add(rows("", "#", ""))
        strip.add(rows("", ""))
        strip.endPage()
        strip.add(rows("#"))

        assertArrayEquals(
            bytes(0x1D, 0x76, 0x30, 0, 2, 0, 1, 0, 0x80, 0) +
                bytes(0x1D, 0x76, 0x30, 0, 2, 0, 1, 0, 0, 0) +
                bytes(0x1D, 0x76, 0x30, 0, 2, 0, 2, 0, 0, 0, 0x80, 0) +
                bytes(0x1D, 0x76, 0x30, 0, 2, 0, 1, 0, 0x80, 0),
            paper.toByteArray(),
        )
    }

    @Test
    fun sendsNoMoreThanASmallPrinterKeeps() {
        strip.add(IntArray(16 * 300) { BLACK })

        val heights = mutableListOf<Int>()
        val sent = paper.toByteArray()
        var at = 0

        while (at < sent.size) {
            heights += (sent[at + 6].toInt() and 0xFF) + (sent[at + 7].toInt() shl 8)
            at += 8 + 2 * heights.last()
        }

        assertEquals(listOf(128, 128, 44), heights)
    }

    @Test
    fun burnsADotWhenHalfOfItIsCovered() {
        fun grey(light: Int) = BLACK or (light shl 16) or (light shl 8) or light

        strip.add(intArrayOf(grey(0), grey(120), grey(135), grey(255)) + IntArray(12) { WHITE })

        assertEquals(0xC0, paper.toByteArray()[8].toInt() and 0xFF)
    }
}
