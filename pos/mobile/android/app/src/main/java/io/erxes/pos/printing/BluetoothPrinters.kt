package io.erxes.pos.printing

import android.Manifest
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import androidx.annotation.RequiresPermission
import androidx.core.content.ContextCompat
import java.util.UUID

/** The Bluetooth printers the tablet is paired with. A POS machine's own printer is one of them. */
class BluetoothPrinters(private val context: Context) {
    /** Null: the tablet has no Bluetooth. */
    val adapter get() = context.getSystemService(BluetoothManager::class.java)?.adapter

    /** Whether the cashier allowed it. Before Android 12, installing the app did. */
    fun checkPermission() = Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) ==
        PackageManager.PERMISSION_GRANTED

    /** What the tablet is paired with, printers first: few say they are one, so none is left out. */
    fun known(): List<KnownPrinter> {
        if (!checkPermission()) return emptyList()

        return adapter?.bondedDevices.orEmpty()
            .filter { it.type != BluetoothDevice.DEVICE_TYPE_LE }
            .sortedWith(compareBy({ doubtOf(it.bluetoothClass) }, { nameOf(it) }))
            .map { KnownPrinter("bt:${it.address}", nameOf(it) ?: it.address) }
    }

    /** What the shop called it in Android's settings, else what it calls itself. */
    @RequiresPermission(Manifest.permission.BLUETOOTH_CONNECT)
    private fun nameOf(device: BluetoothDevice): String? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) device.alias ?: device.name else device.name

    /** The higher, the less a device says it prints: earphones, phones and scanners say what they are. */
    private fun doubtOf(kind: BluetoothClass?) = when (kind?.majorDeviceClass) {
        BluetoothClass.Device.Major.IMAGING -> 0
        null, BluetoothClass.Device.Major.MISC, BluetoothClass.Device.Major.UNCATEGORIZED -> 1
        else -> 2
    }

    fun connect(printer: Printer.Bluetooth, again: Boolean): PrinterLink {
        val bluetooth = adapter ?: throw PrintFailure(PrintProblem.NO_PRINTER)

        if (!checkPermission()) throw PrintFailure(PrintProblem.NO_PERMISSION)
        // Off, Bluetooth knows no paired printer.
        if (!bluetooth.isEnabled) throw PrintFailure(PrintProblem.UNREACHABLE)

        val device = bluetooth.bondedDevices.orEmpty().find { it.address == printer.address }
            ?: throw PrintFailure(PrintProblem.NO_PRINTER)

        // Some printers refuse the secure connection their pairing allows, and take the other.
        val socket = if (again) device.createInsecureRfcommSocketToServiceRecord(SERIAL_PORT)
        else device.createRfcommSocketToServiceRecord(SERIAL_PORT)

        try {
            socket.within(CONNECT_SECONDS) { socket.connect() }
        } catch (error: Exception) {
            socket.close()
            throw error
        }

        return BluetoothLink(socket)
    }

    private class BluetoothLink(private val socket: BluetoothSocket) : PrinterLink {
        private val opened = SystemClock.elapsedRealtime()
        private var written = 0L

        override fun write(bytes: ByteArray) {
            socket.outputStream.write(bytes)
            written += bytes.size
        }

        /**
         * Android takes a receipt at once and sends it as fast as the printer lets it. What it has not
         * sent when the socket closes is lost, and it does not say when all is sent, so this waits as
         * long as the slowest printers need.
         */
        override fun finish() {
            val needed = REST_MS + written / SLOWEST_BYTES_PER_MS

            Thread.sleep(maxOf(0, opened + needed - SystemClock.elapsedRealtime()))
        }

        override fun close() = socket.close()
    }

    private companion object {
        /** Bluetooth's own name for a serial port, which every receipt printer offers. */
        val SERIAL_PORT: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

        const val CONNECT_SECONDS = 10L

        /** A cheap printer's radio hands it 115,200 bits a second. */
        const val SLOWEST_BYTES_PER_MS = 10
        const val REST_MS = 1_500L
    }
}
