package io.erxes.pos.printing

/** A receipt printer, by the id the till remembers it under. */
sealed interface Printer {
    /** `bt:<MAC>` */
    data class Bluetooth(val address: String) : Printer

    /** `usb:<vendor>:<product>` */
    data class Usb(val vendorId: Int, val productId: Int) : Printer

    /** `tcp:<host>:<port>` */
    data class Network(val host: String, val port: Int) : Printer

    companion object {
        private val BLUETOOTH = Regex("bt:(.+)")
        private val USB = Regex("usb:(\\d{1,5}):(\\d{1,5})")
        private val NETWORK = Regex("tcp:(.+):(\\d{1,5})")

        fun of(id: String): Printer? {
            BLUETOOTH.matchEntire(id)?.let { return Bluetooth(it.groupValues[1]) }
            USB.matchEntire(id)?.let { return Usb(it.groupValues[1].toInt(), it.groupValues[2].toInt()) }

            return NETWORK.matchEntire(id)
                ?.let { Network(it.groupValues[1], it.groupValues[2].toInt()) }
                ?.takeIf { it.port in 1..65_535 }
        }
    }
}

/** A printer the tablet knows now, for the cashier to choose. */
data class KnownPrinter(val id: String, val name: String)

/** Printers of one name, as cheap ones often are, have the end of their ids after it. */
fun List<KnownPrinter>.toldApart(): List<KnownPrinter> = map { printer ->
    if (count { it.name == printer.name } == 1) printer
    else printer.copy(name = "${printer.name} (${printer.id.takeLast(5)})")
}

/** Why nothing was printed: `PrintProblem` in pos/ui/src/device/tillApp.ts, which says it to the cashier. */
enum class PrintProblem(val id: String) {
    NO_PRINTER("no-printer"),
    NO_PERMISSION("no-permission"),
    UNREACHABLE("unreachable"),
    FAILED("failed"),
}

class PrintFailure(val problem: PrintProblem, cause: Throwable? = null) : Exception(problem.id, cause)
