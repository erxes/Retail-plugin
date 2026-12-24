package io.erxes.pos.printing

import java.net.InetSocketAddress
import java.net.Socket

/** A printer on the store's own network. */
class NetworkPrinter(printer: Printer.Network) : PrinterLink {
    private val socket = Socket()

    init {
        try {
            socket.connect(InetSocketAddress(printer.host, printer.port), CONNECT_MS)
        } catch (error: Exception) {
            socket.close()
            throw error
        }
    }

    override fun write(bytes: ByteArray) = socket.getOutputStream().write(bytes)

    /** Ends our side and waits for the printer to end its own, reading what it says of itself. */
    override fun finish() {
        socket.shutdownOutput()
        within(FINISH_SECONDS) { while (socket.getInputStream().read() >= 0) continue }
    }

    override fun close() = socket.close()

    private companion object {
        const val CONNECT_MS = 4_000
        const val FINISH_SECONDS = 5L
    }
}
