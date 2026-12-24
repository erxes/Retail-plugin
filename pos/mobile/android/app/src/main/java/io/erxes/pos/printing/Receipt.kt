package io.erxes.pos.printing

import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.print.PrintAttributes
import android.print.printToFile
import android.webkit.WebView
import androidx.core.graphics.createBitmap
import java.io.File
import java.util.concurrent.CompletableFuture
import kotlin.math.ceil

/** Dots to an inch on receipt printers: 8 to a millimetre. */
private const val DPI = 203

/** A PDF's own unit: 72 to an inch. */
private const val POINTS = 72

/** A metre of paper; a longer receipt goes on over further pages. */
private const val PAGE_MILS = 40_000

/** The width a printer draws on its paper, in dots: 72 mm of an 80 mm roll, 48 mm of a 58 mm one. */
fun dotsOf(paper: Int) = if (paper == 58) 384 else 576

/** Writes the page's print view, as wide as the paper, to a PDF. Call it on the main thread. */
fun WebView.receiptPdf(file: File, dots: Int): CompletableFuture<File> {
    val attributes = PrintAttributes.Builder()
        .setMediaSize(PrintAttributes.MediaSize("receipt", "Receipt", dots * 1000 / DPI, PAGE_MILS))
        .setResolution(PrintAttributes.Resolution("receipt", "Receipt", DPI, DPI))
        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
        .setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME)
        .build()

    return createPrintDocumentAdapter("receipt").printToFile(file, attributes)
}

/** Draws the PDF's pages under each other for a receipt printer, a band at a time, and cuts the paper. */
fun writeReceipt(pdf: File, dots: Int, write: (ByteArray) -> Unit) {
    val strip = Strip(dots, write)
    val band = createBitmap(dots, BAND_ROWS)
    val pixels = IntArray(dots * BAND_ROWS)
    val scale = DPI.toFloat() / POINTS

    write(START)
    PdfRenderer(ParcelFileDescriptor.open(pdf, ParcelFileDescriptor.MODE_READ_ONLY)).use { document ->
        for (index in 0 until document.pageCount) {
            document.openPage(index).use { page ->
                for (top in 0 until ceil(page.height * scale).toInt() step BAND_ROWS) {
                    val place = Matrix().apply {
                        setScale(scale, scale)
                        postTranslate(0f, -top.toFloat())
                    }

                    band.eraseColor(Color.WHITE)
                    page.render(band, null, place, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
                    band.getPixels(pixels, 0, dots, 0, 0, dots, BAND_ROWS)
                    strip.add(pixels)
                }
            }
            strip.endPage()
        }
    }
    band.recycle()
    write(END)
}
