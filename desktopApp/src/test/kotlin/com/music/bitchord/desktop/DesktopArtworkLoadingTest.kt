package com.music.bitchord.desktop

import com.sun.net.httpserver.HttpServer
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.net.InetSocketAddress
import java.util.concurrent.Executors
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import javax.imageio.ImageIO
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class DesktopArtworkLoadingTest {
    @Test fun concurrentRequestsForSameArtworkDownloadAndDecodeOnce() = runBlocking {
        val requests = AtomicInteger()
        val bytes = ByteArrayOutputStream().also {
            ImageIO.write(BufferedImage(8, 8, BufferedImage.TYPE_INT_ARGB), "png", it)
        }.toByteArray()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val executor = Executors.newCachedThreadPool()
        server.executor = executor
        server.createContext("/art.png") { exchange ->
            requests.incrementAndGet()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        try {
            DesktopArtworkCache.clear()
            val url = "http://127.0.0.1:${server.address.port}/art.png"
            val results = List(24) { async(Dispatchers.IO) { DesktopArtworkCache.load(url) } }.awaitAll()
            results.forEach { assertNotNull(it) }
            assertEquals(1, requests.get(), "same artwork must share the cached download and decode")
        } finally {
            server.stop(0)
            executor.shutdownNow()
            DesktopArtworkCache.clear()
        }
    }

    @Test fun differentArtworkRequestsHaveBoundedConcurrency() = runBlocking {
        val active = AtomicInteger()
        val peak = AtomicInteger()
        val firstFour = CountDownLatch(4)
        val release = CountDownLatch(1)
        val bytes = ByteArrayOutputStream().also {
            ImageIO.write(BufferedImage(8, 8, BufferedImage.TYPE_INT_ARGB), "png", it)
        }.toByteArray()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val executor = Executors.newCachedThreadPool()
        server.executor = executor
        server.createContext("/") { exchange ->
            val current = active.incrementAndGet()
            peak.updateAndGet { maxOf(it, current) }
            firstFour.countDown()
            try {
                release.await(5, TimeUnit.SECONDS)
                exchange.sendResponseHeaders(200, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
            } finally { active.decrementAndGet() }
        }
        server.start()
        try {
            DesktopArtworkCache.clear()
            val work = List(12) { index -> async(Dispatchers.IO) {
                DesktopArtworkCache.load("http://127.0.0.1:${server.address.port}/art-$index.png")
            } }
            assertTrue(withContext(Dispatchers.IO) { firstFour.await(3, TimeUnit.SECONDS) })
            assertEquals(4, peak.get(), "loading must allow parallel work without exceeding four downloads")
            release.countDown()
            work.awaitAll().forEach { assertNotNull(it) }
            assertTrue(peak.get() <= 4)
        } finally {
            release.countDown()
            server.stop(0)
            executor.shutdownNow()
            DesktopArtworkCache.clear()
        }
    }
}
