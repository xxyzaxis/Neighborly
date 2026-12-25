package app.neighborly.brand

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View

class StreetView @JvmOverloads constructor(context: Context, attributes: AttributeSet? = null) : View(context, attributes) {
	private class Building(val left: Float, val width: Float, val wall: Float, val roof: Float, val columns: Int, val rows: Int)

	private val buildings = listOf(
		Building(8f, 58f, 34f, 24f, 2, 1),
		Building(78f, 62f, 104f, 0f, 3, 5),
		Building(152f, 54f, 42f, 22f, 2, 1),
		Building(218f, 74f, 74f, 0f, 4, 3),
		Building(304f, 48f, 32f, 20f, 2, 1),
	)
	private val outline = Path()
	private val windows = mutableListOf<RectF>()
	private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		color = context.getColor(R.color.brand)
		style = Paint.Style.STROKE
		strokeWidth = 2.4f
		strokeCap = Paint.Cap.ROUND
		strokeJoin = Paint.Join.ROUND
	}
	private val dark = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = context.getColor(R.color.window_dark) }
	private val bright = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = context.getColor(R.color.window_lit) }
	private val order: List<Int>

	var lit: Float = 0f
		set(value) {
			field = value.coerceIn(0f, 1f)
			invalidate()
		}

	init {
		importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
		buildings.forEach(::add)
		outline.moveTo(1.2f, GROUND)
		outline.lineTo(SCENE_WIDTH - 1.2f, GROUND)
		order = windows.indices.sortedBy { (it * 17) % windows.size }
	}

	private fun add(building: Building) {
		val top = GROUND - building.wall
		val right = building.left + building.width
		outline.moveTo(building.left, GROUND)
		outline.lineTo(building.left, top)
		if (building.roof > 0) outline.lineTo(building.left + building.width / 2, top - building.roof)
		outline.lineTo(right, top)
		outline.lineTo(right, GROUND)
		val cell = building.width / (building.columns + 0.5f)
		val size = cell * 0.5f
		val first = building.left + cell * 0.5f
		for (row in 0 until building.rows) {
			for (column in 0 until building.columns) {
				val x = first + column * cell
				val y = top + 11f + row * 18f
				windows += RectF(x, y, x + size, y + 10f)
			}
		}
	}

	override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
		val width = MeasureSpec.getSize(widthMeasureSpec)
		val natural = (width * SCENE_HEIGHT / SCENE_WIDTH).toInt()
		setMeasuredDimension(width, resolveSize(natural, heightMeasureSpec))
	}

	override fun onDraw(canvas: Canvas) {
		val scale = minOf(width / SCENE_WIDTH, height / SCENE_HEIGHT)
		canvas.translate(0f, height - SCENE_HEIGHT * scale)
		canvas.scale(scale, scale)
		val count = (lit * windows.size).toInt()
		order.forEachIndexed { position, index ->
			canvas.drawRoundRect(windows[index], 1.5f, 1.5f, if (position < count) bright else dark)
		}
		canvas.drawPath(outline, stroke)
	}

	private companion object {
		const val SCENE_WIDTH = 360f
		const val SCENE_HEIGHT = 112f
		const val GROUND = 110f
	}
}
