package io.erxes.pos

import androidx.test.core.app.ActivityScenario
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals

/** The app with a page of the test's own in the till's place. */
class TillPage : AutoCloseable {
    private val app = ActivityScenario.launch(MainActivity::class.java)

    fun onActivity(work: (MainActivity) -> Unit) {
        app.onActivity(work)
    }

    val state get() = app.state

    override fun close() = app.close()

    fun open(name: String, body: String = "") {
        val html = "<title>$name</title>$body"
        val address = "http://localhost/$name"

        onActivity { it.bridge.webView.loadDataWithBaseURL(address, html, "text/html", "utf-8", address) }
        await("\"$name\"", "document.title")
    }

    /** Runs a script in the page, and gives what it comes to as JSON. */
    fun run(script: String): String {
        val answer = CompletableFuture<String>()

        onActivity { it.bridge.webView.evaluateJavascript(script, answer::complete) }

        return answer.get(20, TimeUnit.SECONDS)
    }

    /** Waits until a script comes to that. */
    fun await(expected: String, script: String) {
        val end = System.currentTimeMillis() + 20_000

        while (run(script) != expected && System.currentTimeMillis() < end) Thread.sleep(50)

        assertEquals(expected, run(script))
    }

    /** Calls the app as the till does, and gives its answer as JSON, or the error's words. */
    fun call(method: String, options: String = "{}"): String {
        run(
            """
            answer = null
            Capacitor.Plugins.Till.$method($options).then(
              (given) => { answer = [given ?? {}] },
              (error) => { answer = [error.message] },
            )
            """,
        )
        await("true", "answer !== null")

        return run("answer[0]")
    }
}
