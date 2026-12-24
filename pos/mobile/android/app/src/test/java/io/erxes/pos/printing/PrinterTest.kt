package io.erxes.pos.printing

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PrinterTest {
    @Test
    fun readsTheIdsTheTillKeeps() {
        assertEquals(Printer.Bluetooth("00:11:22:33:44:55"), Printer.of("bt:00:11:22:33:44:55"))
        assertEquals(Printer.Usb(1155, 22339), Printer.of("usb:1155:22339"))
        assertEquals(Printer.Network("192.168.1.50", 9100), Printer.of("tcp:192.168.1.50:9100"))
        assertEquals(Printer.Network("printer.local", 9100), Printer.of("tcp:printer.local:9100"))
    }

    @Test
    fun knowsNoPrinterByAnyOtherId() {
        val others = listOf("", "lpt:1", "bt:", "usb:1155", "usb:a:b") +
            listOf("tcp:192.168.1.50", "tcp::9100", "tcp:192.168.1.50:0", "tcp:192.168.1.50:70000")

        others.forEach { assertNull(it, Printer.of(it)) }
    }

    @Test
    fun tellsPrintersOfOneNameApart() {
        val usb = KnownPrinter("usb:1155:22339", "POS-80")
        val counter = KnownPrinter("bt:00:11:22:33:44:55", "Printer001")
        val kitchen = KnownPrinter("bt:00:11:22:33:66:77", "Printer001")

        assertEquals(
            listOf("POS-80", "Printer001 (44:55)", "Printer001 (66:77)"),
            listOf(usb, counter, kitchen).toldApart().map { it.name },
        )
        assertEquals(listOf(usb, counter), listOf(usb, counter).toldApart())
    }
}
