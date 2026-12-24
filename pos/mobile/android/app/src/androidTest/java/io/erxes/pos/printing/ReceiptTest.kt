package io.erxes.pos.printing

import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.ContextCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ReceiptTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val mainThread = ContextCompat.getMainExecutor(instrumentation.targetContext)
    private val pdf = File(instrumentation.targetContext.cacheDir, "receipt-test.pdf")

    /** Kept here: a WebView nobody holds is gone before its page is loaded. */
    private lateinit var page: WebView

    @After
    fun clean() {
        pdf.delete()
    }

    private fun printed(dots: Int): ByteArray {
        val sent = ByteArrayOutputStream()

        writeReceipt(pdf, dots, sent::write)

        return sent.toByteArray()
    }

    /** 16 white rows, then 8 with the dots 8 to 39 black, and no more, whatever the paper. */
    private fun assertPrintsABox(paper: Int, rowBytes: Int) {
        val dots = dotsOf(paper)
        val white = ByteArray(rowBytes)
        val black = ByteArray(rowBytes) { if (it in 1..4) 0xFF.toByte() else 0 }
        val picture = byteArrayOf(0x1D, 0x76, 0x30, 0, rowBytes.toByte(), 0, 24, 0) +
            List(16) { white }.plus(List(8) { black }).reduce(ByteArray::plus)

        pdf.writePages(dots, 300 to listOf(Box(8..39, 16..23)))

        assertEquals(rowBytes * 8, dots)
        assertArrayEquals(
            byteArrayOf(0x1B, 0x40) + picture + byteArrayOf(0x1B, 0x64, 4, 0x1D, 0x56, 0x42, 0),
            printed(dots),
        )
    }

    @Test
    fun sendsAPictureAsWideAsThePaperAndCutsIt() {
        assertPrintsABox(paper = 80, rowBytes = 72)
        assertPrintsABox(paper = 58, rowBytes = 48)
    }

    @Test
    fun goesOnOverPagesAsOneStrip() {
        // A metre of paper, drawn to its end, and what did not fit on it.
        val metre = 2880 to listOf(Box(0..99, 0..9), Box(0..99, 8000..8009))
        val rest = 2880 to listOf(Box(200..299, 0..9))

        pdf.writePages(576, metre, rest)

        val rows = Paper(printed(576)).rows

        assertEquals(8020, rows.size)
        assertEquals((0..9) + (8000..8009), rows.indices.filter { rows[it] == 0..99 })
        assertEquals((8010..8019).toList(), rows.indices.filter { rows[it] == 200..299 })
    }

    @Test
    fun printsThePagesPrintViewAtItsRealSize() {
        load(
            """
            <style>
              @page { margin: 0 } body { margin: 0 } .print { display: none }
              @media print { .screen { display: none } .print { display: block; height: 10mm; background: #000 } }
            </style>
            <p class="screen">Дэлгэц</p><div class="print" style="width: 20mm"></div>
            """,
        )

        listOf(576, 384).forEach { dots ->
            CompletableFuture
                .supplyAsync({ page.receiptPdf(pdf, dots) }, mainThread)
                .thenCompose { it }
                .get(20, TimeUnit.SECONDS)

            val paper = Paper(printed(dots))

            // 8 dots to a millimetre, give or take one at the edges.
            assertEquals(dots, paper.width)
            assertEquals(80.0, paper.rows.size.toDouble(), 1.0)
            paper.rows.forEach { assertEquals(160.0, (it?.last ?: 0).toDouble(), 1.0) }
        }
    }

    private fun load(html: String) {
        val loaded = CountDownLatch(1)

        instrumentation.runOnMainSync {
            page = WebView(instrumentation.targetContext)
            page.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String) = loaded.countDown()
            }
            page.loadDataWithBaseURL("http://localhost/", html, "text/html", "utf-8", null)
        }

        assertTrue("The page did not load", loaded.await(30, TimeUnit.SECONDS))
    }
}
