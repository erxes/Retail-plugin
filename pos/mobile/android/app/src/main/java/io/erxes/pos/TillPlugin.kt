package io.erxes.pos

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Logger
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import io.erxes.pos.printing.BluetoothPrinters
import io.erxes.pos.printing.PrintFailure
import io.erxes.pos.printing.PrintProblem
import io.erxes.pos.printing.Printer
import io.erxes.pos.printing.ReceiptPrinter
import io.erxes.pos.printing.UsbPrinters
import io.erxes.pos.printing.dotsOf
import io.erxes.pos.printing.openPrintDialog
import io.erxes.pos.printing.receiptPdf
import io.erxes.pos.printing.toldApart
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/** What the till's page asks of Android: its hub's database and the receipt printer. */
@CapacitorPlugin(
    name = "Till",
    permissions = [Permission(alias = "bluetooth", strings = [Manifest.permission.BLUETOOTH_CONNECT])],
)
class TillPlugin : Plugin() {
    private val bluetooth by lazy { BluetoothPrinters(context) }

    @PluginMethod
    fun open(call: PluginCall) = withDatabase(call) {
        it.open()
        JSObject()
    }

    @PluginMethod
    fun query(call: PluginCall) = withDatabase(call) {
        JSObject().put("rows", it.query(call.getString("sql").orEmpty(), call.getString("params").orEmpty()))
    }

    /** Runs the calls in the order the page makes them; SQLite's own words are the error. */
    private fun withDatabase(call: PluginCall, work: (Database) -> JSObject) = databaseThread.execute {
        val hub = database ?: Database(context.getDatabasePath("pos.db")).also { database = it }

        try {
            call.resolve(work(hub))
        } catch (error: Exception) {
            call.reject(error.message)
        }
    }

    @PluginMethod
    fun info(call: PluginCall) {
        val maker = Build.MANUFACTURER.replaceFirstChar(Char::uppercase)
        val model = if (Build.MODEL.startsWith(maker, ignoreCase = true)) Build.MODEL else "$maker ${Build.MODEL}"
        val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName

        call.resolve(JSObject().put("model", model).put("version", version))
    }

    @PluginMethod
    fun printers(call: PluginCall) = withBluetooth(call)

    @PluginMethod
    fun print(call: PluginCall) {
        val printer = call.getString("printer")

        when {
            printer == null -> activity.runOnUiThread { openPrintDialog(activity, bridge.webView) { answer(call, it) } }
            printer.startsWith("bt:") -> withBluetooth(call)
            else -> goOn(call)
        }
    }

    /** Asks for what Bluetooth lacks, the permission and then being on; the call goes on either way. */
    private fun withBluetooth(call: PluginCall) {
        if (bluetooth.adapter == null || bluetooth.checkPermission()) turnBluetoothOn(call)
        else requestPermissionForAlias("bluetooth", call, "bluetoothAnswered")
    }

    @PermissionCallback
    private fun bluetoothAnswered(call: PluginCall) = turnBluetoothOn(call)

    private fun turnBluetoothOn(call: PluginCall) {
        if (!bluetooth.checkPermission() || bluetooth.adapter?.isEnabled != false) return goOn(call)

        try {
            startActivityForResult(call, Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), "bluetoothTurnedOn")
        } catch (_: ActivityNotFoundException) {
            goOn(call)
        }
    }

    @ActivityCallback
    private fun bluetoothTurnedOn(call: PluginCall, result: ActivityResult) = goOn(call)

    private fun goOn(call: PluginCall) = if (call.methodName == "print") printReceipt(call) else tellPrinters(call)

    private fun tellPrinters(call: PluginCall) {
        val known = (UsbPrinters(context).known() + bluetooth.known()).toldApart()
        val printers = JSArray(known.map { JSObject().put("id", it.id).put("name", it.name) })

        call.resolve(JSObject().put("printers", printers))
    }

    private fun printReceipt(call: PluginCall) = printerThread.execute {
        val receipt = File(context.cacheDir, "receipt.pdf")

        try {
            val printer = Printer.of(call.getString("printer").orEmpty()) ?: throw PrintFailure(PrintProblem.NO_PRINTER)
            val dots = dotsOf(call.getInt("paper") ?: 80)

            drawReceipt(receipt, dots)
            ReceiptPrinter(context).print(receipt, dots, printer) { answer(call, null) }
        } catch (failure: PrintFailure) {
            answer(call, failure.problem)
        } catch (error: Exception) {
            Logger.error("The receipt was not printed", error)
            answer(call, PrintProblem.FAILED)
        } finally {
            receipt.delete()
        }
    }

    /** The page draws it on the main thread, and holds it on screen until this call is answered. */
    private fun drawReceipt(file: File, dots: Int) {
        CompletableFuture
            .supplyAsync({ bridge.webView.receiptPdf(file, dots) }, ContextCompat.getMainExecutor(context))
            .thenCompose { it }
            .get(DRAW_SECONDS, TimeUnit.SECONDS)
    }

    private fun answer(call: PluginCall, problem: PrintProblem?) =
        call.resolve(JSObject().put("problem", problem?.id ?: JSONObject.NULL))

    /**
     * One database and one receipt at a time for the whole app: a page loaded again, or an activity
     * Android made anew, goes on with what the last one left.
     */
    private companion object {
        val databaseThread: ExecutorService = Executors.newSingleThreadExecutor { Thread(it, "database") }
        val printerThread: ExecutorService = Executors.newSingleThreadExecutor { Thread(it, "printer") }
        var database: Database? = null

        const val DRAW_SECONDS = 20L
    }
}
