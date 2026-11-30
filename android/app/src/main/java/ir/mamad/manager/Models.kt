package ir.mamad.manager

import org.json.JSONArray
import org.json.JSONObject

data class OrderItem(
    val id: String,
    val name: String,
    val qty: Int,
    val price: Int
)

data class ManagerOrder(
    val id: String,
    val createdAt: String,
    val name: String,
    val phone: String,
    val repDesc: String,
    val items: List<OrderItem>
) {
    fun itemsSummary(): String {
        if (items.isEmpty()) return "بدون آیتم"
        return items.joinToString("\n") { item ->
            val pricePart = if (item.price > 0) {
                " — ${item.price} تومان"
            } else {
                ""
            }
            "• ${item.name} × ${item.qty}$pricePart"
        }
    }

    companion object {
        fun fromJson(obj: JSONObject): ManagerOrder {
            val itemsJson = obj.optJSONArray("items") ?: JSONArray()
            val items = mutableListOf<OrderItem>()
            for (i in 0 until itemsJson.length()) {
                val row = itemsJson.optJSONObject(i) ?: continue
                items.add(
                    OrderItem(
                        id = row.optString("id"),
                        name = row.optString("name").ifBlank { row.optString("id") },
                        qty = row.optInt("qty", 1),
                        price = row.optInt("price", 0)
                    )
                )
            }
            return ManagerOrder(
                id = obj.optString("id"),
                createdAt = obj.optString("createdAt"),
                name = obj.optString("name"),
                phone = obj.optString("phone"),
                repDesc = obj.optString("rep_desc"),
                items = items
            )
        }
    }
}
