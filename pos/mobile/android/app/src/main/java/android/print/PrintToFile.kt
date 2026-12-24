package android.print

import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.IOException
import java.util.concurrent.CompletableFuture

/**
 * Writes a print document to a PDF file, as Android's print dialog would. It is in this package because
 * no other may construct the callbacks. The document answers on the thread that calls this, the main one.
 */
fun PrintDocumentAdapter.printToFile(file: File, attributes: PrintAttributes): CompletableFuture<File> {
    val printed = CompletableFuture<File>()
    val output = ParcelFileDescriptor.open(
        file,
        ParcelFileDescriptor.MODE_CREATE or ParcelFileDescriptor.MODE_TRUNCATE or ParcelFileDescriptor.MODE_READ_WRITE,
    )

    printed.whenComplete { _, _ ->
        output.close()
        onFinish()
    }

    val written = object : PrintDocumentAdapter.WriteResultCallback() {
        override fun onWriteFinished(pages: Array<PageRange>) {
            printed.complete(file)
        }

        override fun onWriteFailed(error: CharSequence?) {
            printed.completeExceptionally(IOException("The page was not written: $error"))
        }

        override fun onWriteCancelled() = onWriteFailed("cancelled")
    }

    val laidOut = object : PrintDocumentAdapter.LayoutResultCallback() {
        override fun onLayoutFinished(info: PrintDocumentInfo, changed: Boolean) {
            onWrite(arrayOf(PageRange.ALL_PAGES), output, CancellationSignal(), written)
        }

        override fun onLayoutFailed(error: CharSequence?) {
            printed.completeExceptionally(IOException("The page was not laid out: $error"))
        }

        override fun onLayoutCancelled() = onLayoutFailed("cancelled")
    }

    onStart()
    onLayout(null, attributes, CancellationSignal(), laidOut, null)

    return printed
}
