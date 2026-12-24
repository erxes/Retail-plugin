package io.erxes.pos.printing

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbEndpoint
import android.hardware.usb.UsbInterface
import android.hardware.usb.UsbManager
import androidx.core.content.ContextCompat
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** The USB printers plugged into the tablet. */
class UsbPrinters(private val context: Context) {
    private val manager get() = context.getSystemService(UsbManager::class.java)

    private val printers get() = manager?.deviceList.orEmpty().values.filter { portOf(it) != null }

    fun known(): List<KnownPrinter> = printers
        .map { KnownPrinter("usb:${it.vendorId}:${it.productId}", it.productName ?: it.manufacturerName ?: "USB") }
        .distinct()
        .sortedBy { it.name }

    fun connect(printer: Printer.Usb): PrinterLink {
        val usb = manager
        val device = printers.find { it.vendorId == printer.vendorId && it.productId == printer.productId }
        val (port, input) = device?.let(::portOf) ?: throw PrintFailure(PrintProblem.NO_PRINTER)

        if (!usb.hasPermission(device)) ask(usb, device)
        if (!usb.hasPermission(device)) throw PrintFailure(PrintProblem.NO_PERMISSION)

        val connection = usb.openDevice(device) ?: throw IOException("The printer did not open")

        if (!connection.claimInterface(port, true)) {
            connection.close()
            throw IOException("Another app has the printer")
        }

        return UsbLink(connection, port, input)
    }

    /** Android asks the cashier; this waits for the answer. */
    private fun ask(usb: UsbManager, device: UsbDevice) {
        val answered = CountDownLatch(1)
        val answer = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) = answered.countDown()
        }

        ContextCompat.registerReceiver(
            context,
            answer,
            IntentFilter(ANSWERED),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        try {
            val answeredTo = Intent(ANSWERED).setPackage(context.packageName)

            usb.requestPermission(
                device,
                PendingIntent.getBroadcast(context, 0, answeredTo, PendingIntent.FLAG_IMMUTABLE),
            )
            answered.await(ANSWER_SECONDS, TimeUnit.SECONDS)
        } finally {
            context.unregisterReceiver(answer)
        }
    }

    private class UsbLink(
        private val connection: UsbDeviceConnection,
        private val port: UsbInterface,
        private val input: UsbEndpoint,
    ) : PrinterLink {
        override fun write(bytes: ByteArray) {
            var sent = 0

            while (sent < bytes.size) {
                val size = minOf(bytes.size - sent, TRANSFER_BYTES)
                val taken = connection.bulkTransfer(input, bytes, sent, size, TRANSFER_MS)

                if (taken <= 0) throw IOException("The printer takes no more")
                sent += taken
            }
        }

        /** A transfer ends when the printer has it. */
        override fun finish() = Unit

        override fun close() {
            connection.releaseInterface(port)
            connection.close()
        }
    }

    private companion object {
        const val ANSWERED = "io.erxes.pos.USB_ANSWERED"
        const val ANSWER_SECONDS = 60L

        /** The most Android 8 takes at a time. */
        const val TRANSFER_BYTES = 16_384
        const val TRANSFER_MS = 15_000

        /** Where a printer takes what it prints; null: the device is no printer. */
        fun portOf(device: UsbDevice): Pair<UsbInterface, UsbEndpoint>? =
            (0 until device.interfaceCount).map(device::getInterface)
                .filter { it.interfaceClass == UsbConstants.USB_CLASS_PRINTER }
                .firstNotNullOfOrNull { port -> inputOf(port)?.let { port to it } }

        fun inputOf(port: UsbInterface): UsbEndpoint? =
            (0 until port.endpointCount).map(port::getEndpoint).find {
                it.type == UsbConstants.USB_ENDPOINT_XFER_BULK && it.direction == UsbConstants.USB_DIR_OUT
            }
    }
}
