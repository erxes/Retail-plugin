package io.erxes.pos.printing

import android.content.Context
import java.io.File
import java.io.IOException

/**
 * Prints a receipt on the printer the till names. Each one gets a connection of its own, so several
 * tills can share a printer. For one thread, which it holds until the printer has it all.
 */
class ReceiptPrinter(context: Context) {
    private val bluetooth = BluetoothPrinters(context)
    private val usb = UsbPrinters(context)

    /** Prints `receipt`, a PDF as wide as `dots`; `sent` hears when the last of it left the till. */
    fun print(receipt: File, dots: Int, printer: Printer, sent: () -> Unit) {
        val link = connect(printer)
        val write = { bytes: ByteArray -> link.within(WRITE_SECONDS) { link.write(bytes) } }

        try {
            if (printer in brokenOff) write(FILLER)
            brokenOff += printer
            writeReceipt(receipt, dots, write)
            brokenOff -= printer
            sent()
            // The receipt is out: how its connection ends changes nothing.
            runCatching { link.finish() }
        } finally {
            runCatching { link.close() }
        }
    }

    /** A sleeping printer often wakes on a call it does not answer, so each one gets a second. */
    private fun connect(printer: Printer): PrinterLink =
        try {
            open(printer, again = false)
        } catch (_: IOException) {
            Thread.sleep(REST_MS)
            try {
                open(printer, again = true)
            } catch (error: IOException) {
                throw PrintFailure(PrintProblem.UNREACHABLE, error)
            }
        }

    private fun open(printer: Printer, again: Boolean): PrinterLink = when (printer) {
        is Printer.Bluetooth -> bluetooth.connect(printer, again)
        is Printer.Usb -> usb.connect(printer)
        is Printer.Network -> NetworkPrinter(printer)
    }

    private companion object {
        /** The printers whose last receipt did not get through, most often as the paper ran out. */
        val brokenOff = mutableSetOf<Printer>()

        /** Longer than any printer needs for a band: past it, it is out of paper, or gone. */
        const val WRITE_SECONDS = 15L
        const val REST_MS = 700L
    }
}
