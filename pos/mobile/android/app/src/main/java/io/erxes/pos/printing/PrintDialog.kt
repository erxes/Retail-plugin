package io.erxes.pos.printing

import android.app.Activity
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintManager
import android.webkit.WebView
import io.erxes.pos.R

/** Opens Android's own print dialog on the page; `closed` hears when Android needs the page no more. */
fun openPrintDialog(activity: Activity, page: WebView, closed: (PrintProblem?) -> Unit) {
    val prints = activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PRINTING)
    val manager = activity.getSystemService(PrintManager::class.java)

    // A POS machine's Android may come without it.
    if (!prints || manager == null) return closed(PrintProblem.NO_PRINTER)

    val name = activity.getString(R.string.app_name)

    manager.print(name, WatchedDocument(page.createPrintDocumentAdapter(name)) { closed(null) }, null)
}

/** The page's print document, which draws the page each time the dialog asks: until it is finished. */
private class WatchedDocument(
    private val document: PrintDocumentAdapter,
    private val finished: () -> Unit,
) : PrintDocumentAdapter() {
    override fun onStart() = document.onStart()

    override fun onLayout(
        old: PrintAttributes?,
        new: PrintAttributes,
        cancel: CancellationSignal,
        callback: LayoutResultCallback,
        extras: Bundle?,
    ) = document.onLayout(old, new, cancel, callback, extras)

    override fun onWrite(
        pages: Array<PageRange>,
        output: ParcelFileDescriptor,
        cancel: CancellationSignal,
        callback: WriteResultCallback,
    ) = document.onWrite(pages, output, cancel, callback)

    override fun onFinish() {
        document.onFinish()
        finished()
    }
}
