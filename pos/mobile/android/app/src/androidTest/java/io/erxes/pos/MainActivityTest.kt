package io.erxes.pos

import android.content.Intent
import android.net.Uri
import android.view.WindowManager
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivityTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    private fun TillPage.pressBack() = onActivity { it.onBackPressedDispatcher.onBackPressed() }

    @Test
    fun backClosesWhatIsOpenThenGoesAPageBackAndNeverLeaves() {
        TillPage().use { till ->
            till.open("goods")
            till.onActivity { it.bridge.webView.clearHistory() }
            till.open(
                "sale",
                """
                <dialog open>Төлбөр</dialog>
                <script>
                  document.addEventListener('keydown', (event) => {
                    const dialog = document.querySelector('dialog')
                    if (event.key !== 'Escape' || !dialog) return
                    event.preventDefault()
                    dialog.remove()
                  })
                </script>
                """,
            )

            till.pressBack()
            till.await("0", "document.querySelectorAll('dialog').length")
            assertEquals("\"sale\"", till.run("document.title"))

            till.pressBack()
            till.await("\"goods\"", "document.title")

            till.pressBack()
            assertEquals("\"goods\"", till.run("document.title"))
            assertEquals(Lifecycle.State.RESUMED, till.state)
        }
    }

    @Test
    fun keepsTheScreenOn() {
        TillPage().use { till ->
            till.onActivity {
                assertNotEquals(0, it.window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    @Test
    fun hearsASetupLinkOnce() {
        val link = Uri.parse("erxes-pos://connect?url=https%3A%2F%2Fretail.example&code=K7QF3MWX9P")
        val opened = Intent(Intent.ACTION_VIEW, link, instrumentation.targetContext, MainActivity::class.java)
        val till = instrumentation.startActivitySync(opened.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity

        assertEquals(link, till.bridge.intentUri)

        // Android makes the activity anew, as after it took its memory, and hands it the same link.
        val anew = instrumentation.addMonitor(MainActivity::class.java.name, null, false)

        instrumentation.runOnMainSync(till::recreate)

        val again = anew.waitForActivityWithTimeout(20_000) as MainActivity

        assertNull(again.bridge.intentUri)
        instrumentation.runOnMainSync(again::finish)
    }
}
