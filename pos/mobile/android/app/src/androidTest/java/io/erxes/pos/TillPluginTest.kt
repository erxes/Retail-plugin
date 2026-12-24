package io.erxes.pos

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.erxes.pos.printing.Paper
import java.net.ServerSocket
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import kotlin.math.sqrt
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** The calls of `plugin.ts` in pos/ui/src/device, made from a page. */
@RunWith(AndroidJUnit4::class)
class TillPluginTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    @Test
    fun keepsTheHubsDatabase() {
        TillPage().use { till ->
            till.open("till")

            val given = """JSON.stringify([1766555000123, 'Өргөө "сүү"', null])"""

            assertEquals("{}", till.call("open"))
            till.call("query", "{ sql: 'SELECT ?, ?, ?', params: $given }")
            assertEquals("true", till.run("answer[0].rows === '[' + $given + ']'"))
            assertEquals(
                "\"no such table: nowhere\"",
                till.call("query", "{ sql: 'SELECT * FROM nowhere', params: '[]' }"),
            )
        }
    }

    /** On a busy tablet, a page loaded again (after a sign-out, say) lost one first answer in twenty. */
    @Test
    fun answersEachPagesFirstCall() {
        val busy = AtomicBoolean(true)
        val load = List(8) { thread { while (busy.get()) sqrt(System.nanoTime().toDouble()) } }

        try {
            TillPage().use { till ->
                repeat(80) {
                    till.open("till-$it")
                    till.call("info")
                }
            }
        } finally {
            busy.set(false)
            load.forEach(Thread::join)
        }
    }

    @Test
    fun namesTheDeviceAndTheApp() {
        val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName

        TillPage().use { till ->
            till.open("till")
            till.call("info")

            assertEquals("\"$version\"", till.run("answer[0].version"))
            assertEquals("true", till.run("answer[0].model.length > 3"))
        }
    }

    @Test
    fun printsThePageOnAPrinterOfTheNetwork() {
        ServerSocket(0).use { server ->
            val paper = CompletableFuture.supplyAsync {
                server.accept().use { Paper(it.getInputStream().readBytes()) }
            }

            TillPage().use { till ->
                till.open(
                    "till",
                    """
                    <style>
                      @page { margin: 0 } body { margin: 0 } .receipt { display: none }
                      @media print { p { display: none } .receipt { display: block; height: 10mm; background: #000 } }
                    </style>
                    <p>Борлуулалт</p><div class="receipt"></div>
                    """,
                )

                val printer = "tcp:127.0.0.1:${server.localPort}"

                assertEquals("""{"problem":null}""", till.call("print", "{ printer: '$printer', paper: 58 }"))
            }

            val printed = paper.get(20, TimeUnit.SECONDS)

            assertEquals(384, printed.width)
            assertEquals(80.0, printed.rows.size.toDouble(), 1.0)
        }
    }

    @Test
    fun saysWhyNothingWasPrinted() {
        TillPage().use { till ->
            till.open("till")

            assertEquals("""{"problem":"no-printer"}""", till.call("print", "{ printer: 'lpt:1', paper: 80 }"))
        }
    }
}
