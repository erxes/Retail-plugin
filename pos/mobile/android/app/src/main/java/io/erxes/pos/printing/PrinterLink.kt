package io.erxes.pos.printing

import java.io.Closeable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** An open way to a printer, for one receipt. */
interface PrinterLink : Closeable {
    fun write(bytes: ByteArray)

    /** Waits for what is written to reach the printer: closing at once would lose a receipt's end. */
    fun finish()
}

private val clock = Executors.newSingleThreadScheduledExecutor { Thread(it, "printer-clock") }

/**
 * Does something that may hang, closing this when it does. A printer out of paper takes no more and
 * says nothing; a write to it only ends when its connection does.
 */
fun <T> Closeable.within(seconds: Long, work: () -> T): T {
    val alarm = clock.schedule({ close() }, seconds, TimeUnit.SECONDS)

    return try {
        work()
    } finally {
        alarm.cancel(false)
    }
}
