package io.erxes.pos

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.getcapacitor.BridgeActivity
import com.getcapacitor.WebViewListener

/** The till: one page in a WebView, on the screen for as long as the store is open. */
class MainActivity : BridgeActivity() {
    /** The splash stays until there is something under it. */
    private var loaded = false

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen().setKeepOnScreenCondition { !loaded }
        forgetOldLink(savedInstanceState)
        registerPlugin(TillPlugin::class.java)
        bridgeBuilder.addWebViewListener(PageListener())
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Capacitor's SystemBars keeps the page between the bars and above the keyboard.
        val bars = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(bars, bars)

        val page = bridge?.webView

        // Android has no WebView at all, and Capacitor's screen saying so is up.
        if (page == null) loaded = true else prepare(page)
    }

    /** Android opens the app with its last setup link again when it is started from the recent apps. */
    private fun forgetOldLink(savedInstanceState: Bundle?) {
        val again = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0

        if (again || savedInstanceState != null) intent = Intent(Intent.ACTION_MAIN)
    }

    private fun prepare(page: WebView) {
        // The till's letters, and a receipt's, have sizes of their own, whatever the tablet's setting.
        page.settings.textZoom = 100
        // Cashiers share the till, so Android keeps no one's password to offer it to the next.
        page.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS

        onBackPressedDispatcher.addCallback(this) { goBack(page) }
        greetFromEachPage(page)
        refuseOldWebView(page)
    }

    /**
     * Capacitor learns where a page hears its answers from the page's first message, but only after it
     * passed that message on. A call answered by then is answered to the page before, and one loaded
     * again waits for good. So every page says something first that is no call.
     */
    private fun greetFromEachPage(page: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return

        WebViewCompat.addDocumentStartJavaScript(page, GREETING, setOf(bridge.localUrl))
    }

    /**
     * Back does what Escape does on a keyboard: it closes what is open over the till, so no page is
     * turned under a payment. With nothing open it goes a page back, and from the first one nowhere:
     * it never leaves the till.
     */
    private fun goBack(page: WebView) {
        page.evaluateJavascript(ESCAPE) { untaken ->
            if (untaken == "true" && page.canGoBack()) page.goBack()
        }
    }

    /**
     * Capacitor compares a WebView's version with the oldest one the till runs in. Huawei numbers its
     * WebView in its own way, so what counts is the Chrome it is made of.
     */
    private fun refuseOldWebView(page: WebView) {
        val chrome = Regex("Chrome/(\\d+)").find(page.settings.userAgentString)?.groupValues?.last()?.toInt()

        if (chrome != null && chrome < bridge.config.minWebViewVersion) page.loadUrl(bridge.errorUrl)
    }

    private inner class PageListener : WebViewListener() {
        override fun onPageLoaded(webView: WebView) {
            loaded = true
        }

        /** Android took the page's process, for its memory or a crash: the till opens again by itself. */
        override fun onRenderProcessGone(webView: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()

            return true
        }
    }

    private companion object {
        const val GREETING = """androidBridge.postMessage('{ "type": "greeting" }')"""

        /** Presses Escape in the page: `true` when nothing there took it. */
        const val ESCAPE = """
            (document.activeElement || document).dispatchEvent(
              new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
            )
        """
    }
}
