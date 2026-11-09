package com.music.bitchord.desktop

import java.awt.Point
import java.awt.Rectangle
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopWindowSnapTest {
    private val screen = Rectangle(0, 0, 1440, 900)
    private val area = Rectangle(0, 28, 1440, 832)

    @Test fun topEdgeResizesToWorkAreaInsteadOfOnlyCentering() {
        assertEquals(area, DesktopWindowSnap.target(Point(720, 4), area, screen))
    }

    @Test fun sideEdgesFillRespectiveHalves() {
        assertEquals(Rectangle(0, 28, 720, 832), DesktopWindowSnap.target(Point(1, 400), area, screen))
        assertEquals(Rectangle(720, 28, 720, 832), DesktopWindowSnap.target(Point(1439, 400), area, screen))
        assertNull(DesktopWindowSnap.target(Point(720, 400), area, screen))
        assertNull(DesktopWindowSnap.target(Point(1500, 400), area, screen))
    }

    @Test fun sideDockIsExcludedFromSnappedRectangle() {
        val dockArea = Rectangle(80, 28, 1360, 872)
        assertEquals(Rectangle(80, 28, 680, 872), DesktopWindowSnap.target(Point(0, 400), dockArea, screen))
    }

    @Test fun leftMonitorAndOddWidthsHaveNoGapOrOverlap() {
        val leftScreen = Rectangle(-1365, 0, 1365, 768)
        val leftArea = Rectangle(-1365, 24, 1365, 720)
        val a = DesktopWindowSnap.target(Point(-1365, 400), leftArea, leftScreen)!!
        val b = DesktopWindowSnap.target(Point(-1, 400), leftArea, leftScreen)!!
        assertEquals(a.x + a.width, b.x)
        assertEquals(leftArea.width, a.width + b.width)
        assertTrue(leftArea.contains(a) && leftArea.contains(b))
    }

    @Test fun draggingAwayRestoresPreviousSizeWithinDestinationScreen() {
        val result = DesktopWindowSnap.restored(Rectangle(80, 80, 1000, 700), area,
            Point(1000, 42), area)
        assertEquals(1000, result.width)
        assertEquals(700, result.height)
        assertTrue(area.contains(result))
    }

    @Test fun restoringFromLeftHalfKeepsGrabPointUnderCursor() {
        val floating = Rectangle(100, 100, 1220, 780)
        val snapped = Rectangle(0, 28, 720, 832)
        val pointer = Point(180, 48)
        val result = DesktopWindowSnap.restored(floating, snapped, pointer, area)
        assertEquals(pointer.x, result.x + result.width / 4)
        assertEquals(pointer.y, result.y + 20)
    }

    @Test fun animationStartsAndEndsAtExactBoundsWithoutOvershoot() {
        val from = Rectangle(-300, 200, 1220, 700)
        val to = Rectangle(0, 28, 720, 832)
        assertEquals(from, DesktopWindowSnap.interpolated(from, to, -0.1))
        assertEquals(to, DesktopWindowSnap.interpolated(from, to, 1.1))
        var previous = from
        for (i in 0..100) {
            val frame = DesktopWindowSnap.interpolated(from, to, i / 100.0)
            assertTrue(frame.x in previous.x..to.x)
            assertTrue(frame.y in to.y..previous.y)
            assertTrue(frame.width in to.width..previous.width)
            assertTrue(frame.height in previous.height..to.height)
            previous = frame
        }
    }

    @Test fun animationSlowsNearDestinationRatherThanJumpingImmediately() {
        val from = Rectangle(0, 0, 640, 400)
        val to = Rectangle(0, 0, 1440, 900)
        val quarter = DesktopWindowSnap.interpolated(from, to, 0.25)
        val half = DesktopWindowSnap.interpolated(from, to, 0.5)
        val threeQuarters = DesktopWindowSnap.interpolated(from, to, 0.75)
        assertTrue(quarter.width > from.width && threeQuarters.width < to.width)
        assertTrue(half.width - quarter.width > threeQuarters.width - half.width)
    }
}
