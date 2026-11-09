package com.music.bitchord.desktop

import java.awt.Insets
import java.awt.Rectangle
import javafx.geometry.Rectangle2D
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DesktopWindowSizingTest {
    @Test fun signInOpensCenteredAtCompactSize() {
        val area = Rectangle2D(0.0, 0.0, 1920.0, 1040.0)
        assertEquals(Rectangle2D(720.0, 210.0, 480.0, 620.0), DesktopWebSignIn.openingBounds(area))
    }

    @Test fun signInFitsSmallScaledWorkArea() {
        val area = Rectangle2D(0.0, 32.0, 512.0, 480.0)
        val opening = DesktopWebSignIn.openingBounds(area)
        assertTrue(area.contains(opening))
        assertTrue(opening.width < 480.0)
        assertTrue(opening.height < 480.0)
        assertEquals(area.minX + area.width / 2, opening.minX + opening.width / 2)
        assertEquals(area.minY + area.height / 2, opening.minY + opening.height / 2)
    }

    @Test fun openingWindowFitsLaptopAndDesktopWorkAreas() {
        for ((width, height) in listOf(800 to 600, 1024 to 768, 1280 to 720,
            1366 to 768, 1440 to 900, 1920 to 1080, 2560 to 1440, 3840 to 2160)) {
            val area = DesktopWindowSizing.usableBounds(Rectangle(0, 0, width, height), Insets(28, 0, 64, 0))
            val opening = DesktopWindowSizing.openingBounds(area)
            assertTrue(area.contains(opening), "$opening exceeds $area")
            assertTrue(opening.width <= 1220 && opening.height <= 780)
            assertTrue(opening.width >= minOf(900, area.width))
            assertTrue(opening.height >= minOf(600, area.height))
        }
    }

    @Test fun retinaLogicalCoordinatesAreNotMultipliedAgain() {
        assertEquals(Rectangle(110, 54, 1220, 780), DesktopWindowSizing.openingBounds(Rectangle(0, 28, 1440, 832)))
    }

    @Test fun movingOversizedWindowToSmallerLeftMonitorKeepsItReachable() {
        val area = Rectangle(-1280, 24, 1280, 696)
        val result = DesktopWindowSizing.fit(Rectangle(100, 100, 2440, 1560), area)
        assertEquals(area, result)
    }

    @Test fun offscreenWindowIsMovedWithoutUnnecessaryResize() {
        assertEquals(Rectangle(0, 28, 900, 600), DesktopWindowSizing.fit(
            Rectangle(-400, -300, 900, 600), Rectangle(0, 28, 1440, 832),
        ))
    }
    @Test fun macWindowFitsHalfOfLaptopScreen() {
        for (width in listOf(1280, 1366, 1440, 1512)) {
            val area = Rectangle(0, 28, width, 740)
            val minimum = DesktopWindowSizing.minimumSize(area, mac = true)
            assertTrue(minimum.width <= width / 2, "Minimum $minimum prevents tiling on $width")
            assertTrue(minimum.height <= area.height)
        }
    }

    @Test fun minimumSizeNeverExceedsVerySmallDisplay() {
        val area = Rectangle(-500, 0, 500, 350)
        val minimum = DesktopWindowSizing.minimumSize(area, mac = true)
        assertEquals(java.awt.Dimension(500, 350), minimum)
    }
}
