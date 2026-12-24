package io.erxes.pos.printing

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.DataInputStream
import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** A printer on the network, played by a socket on the device itself. */
@RunWith(AndroidJUnit4::class)
class ReceiptPrinterTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val receipt = File(context.cacheDir, "printer-test.pdf").writePages(576, 300 to listOf(Box(0..99, 0..9)))
    private val port = ServerSocket(0).use { it.localPort }
    private val printer = Printer.Network("127.0.0.1", port)

    @After
    fun clean() {
        receipt.delete()
    }

    private fun listen() = ServerSocket().apply {
        reuseAddress = true
        bind(InetSocketAddress("127.0.0.1", port))
    }

    /** Takes one receipt whole and gives its paper. */
    private fun ServerSocket.takeOne(): CompletableFuture<Paper> = CompletableFuture.supplyAsync {
        use { it.accept().use { sender -> Paper(sender.getInputStream().readBytes()) } }
    }

    @Test
    fun sendsTheWholeReceiptAndSaysSo() {
        val paper = listen().takeOne()
        var sent = false

        ReceiptPrinter(context).print(receipt, 576, printer) { sent = true }

        val printed = paper.get(10, TimeUnit.SECONDS)

        assertEquals(List(10) { 0..99 }, printed.rows)
        assertEquals(0, printed.ignored)
        assertTrue(sent)
    }

    @Test
    fun callsASleepingPrinterTwice() {
        val printing = CompletableFuture.runAsync { ReceiptPrinter(context).print(receipt, 576, printer) {} }

        // It refuses the first call, and answers the next.
        Thread.sleep(200)

        val paper = listen().takeOne()

        printing.get(20, TimeUnit.SECONDS)
        assertEquals(10, paper.get(10, TimeUnit.SECONDS).rows.size)
    }

    @Test
    fun fillsThePictureAReceiptBrokeOffIn() {
        val server = listen()

        // The printer goes away in the middle of the first picture.
        val gone = CompletableFuture.runAsync {
            server.accept().use {
                DataInputStream(it.getInputStream()).readFully(ByteArray(1_000))
                it.setSoLinger(true, 0)
            }
        }

        receipt.writePages(576, 2880 to listOf(Box(0..99, 0..8000)))

        assertThrows(IOException::class.java) { ReceiptPrinter(context).print(receipt, 576, printer) {} }
        gone.get(10, TimeUnit.SECONDS)

        // What it still waits for is less than the largest picture sent, and is filled before the next receipt.
        val next = server.takeOne()

        receipt.writePages(576, 300 to listOf(Box(0..99, 0..9)))
        ReceiptPrinter(context).print(receipt, 576, printer) {}

        val paper = next.get(10, TimeUnit.SECONDS)

        assertEquals(BAND_ROWS * 72, paper.ignored)
        assertEquals(10, paper.rows.size)
    }

    @Test
    fun saysThatNoPrinterAnswers() {
        var sent = false

        val failure = assertThrows(PrintFailure::class.java) {
            ReceiptPrinter(context).print(receipt, 576, printer) { sent = true }
        }

        assertEquals(PrintProblem.UNREACHABLE, failure.problem)
        assertFalse(sent)
    }

    @Test
    fun saysThatAUsbPrinterIsNotPluggedIn() {
        val failure = assertThrows(PrintFailure::class.java) {
            ReceiptPrinter(context).print(receipt, 576, Printer.Usb(1155, 22339)) {}
        }

        assertEquals(PrintProblem.NO_PRINTER, failure.problem)
    }
}
