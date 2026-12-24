package io.erxes.pos

import android.database.SQLException
import androidx.sqlite.SQLITE_DATA_FLOAT
import androidx.sqlite.SQLITE_DATA_INTEGER
import androidx.sqlite.SQLITE_DATA_NULL
import androidx.sqlite.SQLITE_DATA_TEXT
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.SQLiteStatement
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/**
 * The hub's SQLite file, over one connection. It is for one thread at a time. SQLite comes with the
 * app, so every device has the same version of it.
 */
class Database(private val file: File) {
    private var connection: SQLiteConnection? = null

    /** The last statements used, the longest unused first: most of a till's are the same few. */
    private val prepared = LinkedHashMap<String, SQLiteStatement>()

    /** Opens the file anew. One left open is closed, which takes back what it had not committed. */
    fun open() = inSqlitesWords {
        close()
        file.parentFile?.mkdirs()
        connection = BundledSQLiteDriver().open(file.path)
    }

    fun close() {
        prepared.values.forEach { it.close() }
        prepared.clear()
        connection?.close()
        connection = null
    }

    /** Runs one statement with a JSON array of values; answers its rows, as JSON arrays of values. */
    fun query(sql: String, params: String): String = inSqlitesWords {
        val statement = prepared.remove(sql) ?: prepare(sql)

        try {
            bind(statement, JSONArray(params))
            val rows = rowsOf(statement)
            statement.reset()
            statement.clearBindings()
            prepared[sql] = statement
            if (prepared.size > KEPT) prepared.remove(prepared.keys.first())?.close()

            rows
        } catch (error: Exception) {
            statement.close()
            throw error
        }
    }

    /** The driver puts "Error code: 19, message: " before what SQLite says; the hub reads only that. */
    private fun <T> inSqlitesWords(work: () -> T): T = try {
        work()
    } catch (error: SQLException) {
        throw SQLException(error.message?.substringAfter(", message: "), error)
    }

    private fun prepare(sql: String): SQLiteStatement {
        val open = connection ?: throw SQLException("The database is not open")

        return open.prepare(sql)
    }

    private fun bind(statement: SQLiteStatement, params: JSONArray) {
        for (index in 0 until params.length()) {
            val at = index + 1

            when (val value = params.get(index)) {
                JSONObject.NULL -> statement.bindNull(at)
                is String -> statement.bindText(at, value)
                is Boolean -> statement.bindBoolean(at, value)
                is Int -> statement.bindLong(at, value.toLong())
                is Long -> statement.bindLong(at, value)
                is Double -> statement.bindDouble(at, value)
                else -> throw SQLException("SQLite keeps no such value: $value")
            }
        }
    }

    private fun rowsOf(statement: SQLiteStatement): String {
        val rows = StringBuilder("[")

        while (statement.step()) {
            rows.append(if (rows.length == 1) "[" else ",[")
            for (column in 0 until statement.getColumnCount()) {
                if (column > 0) rows.append(',')
                rows.append(valueOf(statement, column))
            }
            rows.append(']')
        }

        return rows.append(']').toString()
    }

    private fun valueOf(statement: SQLiteStatement, column: Int): String =
        when (statement.getColumnType(column)) {
            SQLITE_DATA_NULL -> "null"
            SQLITE_DATA_INTEGER -> statement.getLong(column).toString()
            SQLITE_DATA_FLOAT -> realOf(statement.getDouble(column))
            SQLITE_DATA_TEXT -> JSONObject.quote(statement.getText(column))
            else -> throw SQLException("Column ${statement.getColumnName(column)} holds a blob")
        }

    /** JSON has no infinity, but a number past every double is read as it. */
    private fun realOf(value: Double) = when (value) {
        Double.POSITIVE_INFINITY -> "1e999"
        Double.NEGATIVE_INFINITY -> "-1e999"
        else -> value.toString()
    }

    private companion object {
        const val KEPT = 64
    }
}
