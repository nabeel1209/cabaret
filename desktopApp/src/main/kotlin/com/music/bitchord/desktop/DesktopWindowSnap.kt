package com.music.bitchord.desktop

import java.awt.GraphicsConfiguration
import java.awt.GraphicsEnvironment
import java.awt.Point
import java.awt.Rectangle
import java.awt.Window
import java.util.WeakHashMap
import javax.swing.Timer
import kotlin.math.roundToInt

/** Edge resizing for the custom macOS frame. Coordinates are AWT logical screen coordinates. */
internal object DesktopWindowSnap {
    private data class Saved(val floating: Rectangle, val snapped: Rectangle)
    private val saved = WeakHashMap<Window, Saved>()
    private val animations = WeakHashMap<Window, Timer>()

    internal fun target(pointer: Point, area: Rectangle, screen: Rectangle = area): Rectangle? {
        if (!screen.contains(pointer)) return null
        // The menu bar is above the work area; reaching it fills the usable screen.
        if (pointer.y <= area.y + 12) return Rectangle(area)
        val leftWidth = area.width / 2
        return when {
            pointer.x <= area.x + 12 -> Rectangle(area.x, area.y, leftWidth, area.height)
            pointer.x >= area.x + area.width - 12 ->
                Rectangle(area.x + leftWidth, area.y, area.width - leftWidth, area.height)
            else -> null
        }
    }

    internal fun restored(floating: Rectangle, snapped: Rectangle, pointer: Point, area: Rectangle): Rectangle {
        val width = floating.width.coerceAtMost(area.width)
        val height = floating.height.coerceAtMost(area.height)
        val fraction = ((pointer.x - snapped.x).toDouble() / snapped.width).coerceIn(0.0, 1.0)
        // Keep the same point under the cursor, even if part of the restored window extends
        // beyond the edge during the drag. Clamping here makes it jump away from the pointer.
        return Rectangle(
            pointer.x - (width * fraction).roundToInt(),
            pointer.y - (pointer.y - snapped.y).coerceIn(0, 64), width, height,
        )
    }

    private fun screenAt(pointer: Point): GraphicsConfiguration? =
        GraphicsEnvironment.getLocalGraphicsEnvironment().screenDevices
            .map { it.defaultConfiguration }.firstOrNull { it.bounds.contains(pointer) }

    fun begin(window: Window, pointer: Point) {
        val wasAnimating = animations.remove(window)?.let { it.stop(); true } ?: false
        val previous = saved.remove(window) ?: return
        if (!wasAnimating && window.bounds != previous.snapped) return
        val anchor = if (wasAnimating) Rectangle(window.bounds) else previous.snapped
        window.bounds = restored(previous.floating, anchor, pointer,
            DesktopWindowSizing.workArea(screenAt(pointer) ?: window.graphicsConfiguration))
    }

    fun finish(window: Window, pointer: Point) {
        val screen = screenAt(pointer) ?: return
        val area = DesktopWindowSizing.workArea(screen)
        val next = target(pointer, area, screen.bounds) ?: return
        // Narrow displays may not fit two readable columns. In that case, use the full work area.
        val destination = if (next.width < window.minimumSize.width) area else next
        val floating = Rectangle(window.bounds)
        saved[window] = Saved(floating, Rectangle(destination))
        animate(window, Rectangle(destination))
    }

    /** Time-based easing keeps the duration consistent when the event thread drops a frame. */
    internal fun interpolated(from: Rectangle, to: Rectangle, progress: Double): Rectangle {
        val t = progress.coerceIn(0.0, 1.0)
        val eased = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t)
        fun mix(a: Int, b: Int) = (a + (b - a) * eased).roundToInt()
        return Rectangle(mix(from.x, to.x), mix(from.y, to.y),
            mix(from.width, to.width), mix(from.height, to.height))
    }

    private fun animate(window: Window, destination: Rectangle) {
        animations.remove(window)?.stop()
        val from = Rectangle(window.bounds)
        if (from == destination || DesktopPlayerSettings.reduceAnimation.value) {
            window.bounds = destination
            return
        }
        val refresh = window.graphicsConfiguration.device.displayMode.refreshRate
        val interval = if (refresh in 60..240) (1000 / refresh.coerceAtMost(120)).coerceAtLeast(8) else 16
        val startedAt = System.nanoTime()
        var lastApplied = from
        val timer = Timer(interval, null).apply {
            initialDelay = 0
            isCoalesce = true
        }
        timer.addActionListener {
            if (animations[window] !== timer) {
                timer.stop()
                return@addActionListener
            }
            if (!window.isDisplayable || window.bounds != lastApplied) {
                // A new drag, resize, monitor adjustment or disposal takes ownership immediately.
                timer.stop()
                animations.remove(window)
                saved.remove(window)
            } else {
                val progress = (System.nanoTime() - startedAt) / 220_000_000.0
                val frame = interpolated(from, destination, progress)
                if (window.bounds != frame) window.bounds = frame
                lastApplied = Rectangle(window.bounds)
                if (progress >= 1.0) {
                    timer.stop()
                    animations.remove(window)
                }
            }
        }
        animations[window] = timer
        timer.start()
    }
}
