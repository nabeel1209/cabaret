package com.music.bitchord.desktop

import java.awt.Dimension
import java.awt.GraphicsConfiguration
import java.awt.GraphicsEnvironment
import java.awt.Insets
import java.awt.Rectangle
import java.awt.Toolkit
import java.awt.Window
import java.awt.event.ComponentAdapter
import java.awt.event.ComponentEvent

/** AWT bounds already use logical coordinates, including on Retina/HiDPI displays. */
internal object DesktopWindowSizing {
    fun workArea(configuration: GraphicsConfiguration): Rectangle = usableBounds(
        configuration.bounds,
        Toolkit.getDefaultToolkit().getScreenInsets(configuration),
    )

    internal fun usableBounds(screen: Rectangle, insets: Insets): Rectangle = Rectangle(
        screen.x + insets.left,
        screen.y + insets.top,
        (screen.width - insets.left - insets.right).coerceAtLeast(1),
        (screen.height - insets.top - insets.bottom).coerceAtLeast(1),
    )

    internal fun fit(bounds: Rectangle, area: Rectangle): Rectangle {
        val width = bounds.width.coerceIn(1, area.width)
        val height = bounds.height.coerceIn(1, area.height)
        return Rectangle(
            bounds.x.coerceIn(area.x, area.x + area.width - width),
            bounds.y.coerceIn(area.y, area.y + area.height - height),
            width, height,
        )
    }

    internal fun openingBounds(area: Rectangle): Rectangle {
        val width = minOf(1220, (area.width - 32).coerceAtLeast(minOf(900, area.width)))
        val height = minOf(780, (area.height - 32).coerceAtLeast(minOf(600, area.height)))
        return Rectangle(area.x + (area.width - width) / 2, area.y + (area.height - height) / 2, width, height)
    }

    fun initialBounds(): Rectangle = openingBounds(workArea(
        GraphicsEnvironment.getLocalGraphicsEnvironment().defaultScreenDevice.defaultConfiguration,
    ))

    internal fun minimumSize(area: Rectangle, mac: Boolean = DesktopPlatform.isMac): Dimension =
        Dimension(minOf(if (mac) 640 else 900, area.width), minOf(if (mac) 400 else 600, area.height))

    fun install(window: Window, initial: Rectangle) {
        fun constrain(area: Rectangle) {
            window.minimumSize = minimumSize(area)
            val fitted = fit(window.bounds, area)
            if (window.bounds != fitted) window.bounds = fitted
        }
        var area = workArea(window.graphicsConfiguration)
        window.minimumSize = minimumSize(area)
        window.bounds = fit(initial, area)
        window.addComponentListener(object : ComponentAdapter() {
            override fun componentMoved(e: ComponentEvent) = updateMonitor()
            override fun componentShown(e: ComponentEvent) = updateMonitor()
            override fun componentResized(e: ComponentEvent) = updateMonitor()
            private fun updateMonitor() {
                val next = workArea(window.graphicsConfiguration)
                if (next != area) {
                    area = next
                    constrain(next)
                }
            }
        })
    }
}
