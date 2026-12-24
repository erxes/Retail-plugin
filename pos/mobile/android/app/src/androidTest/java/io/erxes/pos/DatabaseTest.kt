package io.erxes.pos

import android.database.SQLException
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class DatabaseTest {
    private val folder = File(InstrumentationRegistry.getInstrumentation().targetContext.cacheDir, "database-test")
    private val database = Database(File(folder, "pos.db"))

    @Before
    fun open() {
        folder.deleteRecursively()
        database.open()
        rows("CREATE TABLE goods (id TEXT PRIMARY KEY, price INTEGER, weight REAL)")
    }

    @After
    fun close() {
        database.close()
        folder.deleteRecursively()
    }

    private fun rows(sql: String, vararg params: Any?) = JSONArray(database.query(sql, JSONArray(params).toString()))

    private fun value(sql: String, vararg params: Any?) = rows(sql, *params).getJSONArray(0).get(0)

    @Test
    fun answersEveryKindOfValueAsItWasGiven() {
        val text = "Өргөө \"сүү\" 1л \\ 4,500₮\n\t\u0001"
        val row = rows("SELECT ?, ?, ?, ?, ?", 1_766_555_000_123, -7, 0.1, text, JSONObject.NULL).getJSONArray(0)

        assertEquals(1_766_555_000_123, row.getLong(0))
        assertEquals(-7, row.getInt(1))
        assertEquals(0.1, row.getDouble(2), 0.0)
        assertEquals(text, row.getString(3))
        assertTrue(row.isNull(4))
    }

    @Test
    fun keepsWholeNumbersWholeAndNumbersNumbers() {
        listOf(0, 5, 2_147_483_648, 9_007_199_254_740_991, -9_007_199_254_740_991).forEach {
            assertEquals("integer $it", rows("SELECT typeof(?1), ?1", it).getJSONArray(0).join(" ").replace("\"", ""))
        }
        assertEquals("real", value("SELECT typeof(?)", 4500.5))
        assertEquals("text", value("SELECT typeof(?)", "5"))
    }

    @Test
    fun readsNumbersPastEveryDoubleAsInfinite() {
        val row = rows("SELECT 9e999, -9e999").getJSONArray(0)

        assertEquals(Double.POSITIVE_INFINITY, row.getDouble(0), 0.0)
        assertEquals(Double.NEGATIVE_INFINITY, row.getDouble(1), 0.0)
    }

    @Test
    fun failsInSqlitesOwnWordsAndGoesOn() {
        val add = "INSERT INTO goods (id, price) VALUES (?, ?)"

        rows(add, "milk", 4500)

        val twice = assertThrows(SQLException::class.java) { rows(add, "milk", 4600) }
        val unknown = assertThrows(SQLException::class.java) { rows("SELECT * FROM nowhere") }

        assertEquals("UNIQUE constraint failed: goods.id", twice.message)
        assertEquals("no such table: nowhere", unknown.message)

        rows(add, "bread", 2800)
        assertEquals(2, value("SELECT count(*) FROM goods"))
    }

    @Test
    fun givesUpATransactionLeftOpenWhenOpenedAgain() {
        rows("INSERT INTO goods (id) VALUES ('milk')")
        rows("BEGIN IMMEDIATE")
        rows("INSERT INTO goods (id) VALUES ('bread')")

        database.open()

        assertEquals("[[\"milk\"]]", rows("SELECT id FROM goods").toString())
        rows("BEGIN IMMEDIATE")
        rows("INSERT INTO goods (id) VALUES ('flour')")
        rows("COMMIT")
        assertEquals(2, value("SELECT count(*) FROM goods"))
    }

    @Test
    fun bringsTheStockOfThirteenThousandGoods() {
        val count = 13_000

        rows("BEGIN")
        (0 until count).chunked(500).forEach { part ->
            val params = part.flatMap { listOf<Any>("product-$it", it * 100_000L, it / 4.0) }.toTypedArray()

            rows("INSERT INTO goods VALUES ${part.joinToString { "(?, ?, ?)" }}", *params)
        }
        rows("COMMIT")

        val stock = rows("SELECT id, price, weight FROM goods ORDER BY price")

        assertEquals(count, stock.length())
        assertEquals("[\"product-12999\",1299900000,3249.75]", stock.getJSONArray(count - 1).toString())
    }

    @Test
    fun runsAStatementAgainAsTheTablesAreNow() {
        rows("INSERT INTO goods (id) VALUES ('milk')")
        assertEquals(3, rows("SELECT * FROM goods").getJSONArray(0).length())

        rows("ALTER TABLE goods ADD COLUMN box INTEGER DEFAULT 12")
        // More statements than the database keeps ready.
        repeat(200) { assertEquals(it, value("SELECT $it")) }

        assertEquals(12, rows("SELECT * FROM goods").getJSONArray(0).getInt(3))
    }

    @Test
    fun saysWhenItIsNotOpen() {
        database.close()

        assertThrows(SQLException::class.java) { rows("SELECT 1") }
    }
}
