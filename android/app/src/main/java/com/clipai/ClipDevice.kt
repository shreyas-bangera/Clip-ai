package com.clipai

import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.PointF
import android.media.FaceDetector
import android.media.MediaScannerConnection
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.os.Handler
import android.os.Looper
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.util.concurrent.Executors

class ClipDevicePackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(ClipDevice(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class ClipDevice(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val worker = Executors.newSingleThreadExecutor()
    override fun getName(): String = "ClipDevice"

    @ReactMethod
    fun narrate(script: String, path: String, voiceStyle: String, engineName: String, promise: Promise) {
        val main = Handler(Looper.getMainLooper())
        val engine = if (engineName == "Marmalade") "app.marmalade.tts" else "com.github.olga_yakovleva.rhvoice.android"
        main.post {
            var speech: TextToSpeech? = null
            val finished = java.util.concurrent.atomic.AtomicBoolean(false)
            fun finish(error: String?) {
                if (!finished.compareAndSet(false, true)) return
                main.post {
                    speech?.shutdown()
                    if (error == null) promise.resolve(null) else promise.reject("VOICE", error)
                }
            }
            val packages = context.packageManager.queryIntentServices(Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE).setPackage(engine), 0)
            if (packages.isEmpty()) {
                finish("Install $engineName and choose an English voice first.")
                return@post
            }
            main.postDelayed({ finish("$engineName timed out. Check the installed English voice.") }, 180000)
            speech = TextToSpeech(context, { status -> main.post {
                val tts = speech
                if (status != TextToSpeech.SUCCESS || tts == null || tts.setLanguage(java.util.Locale.US) < 0) {
                    finish("Download an English voice in $engineName and retry.")
                } else {
                    if (engineName != "Marmalade") tts.setPitch(when (voiceStyle) { "Deep" -> 0.85f; "Bright" -> 1.12f; "Cute" -> 1.18f; else -> 1f })
                    tts.setSpeechRate(when (voiceStyle) { "Energetic" -> 1.12f; "Cute" -> 1.05f; else -> 1f })
                    tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(id: String?) {}
                        override fun onDone(id: String?) { finish(null) }
                        @Deprecated("Android callback")
                        override fun onError(id: String?) { finish("$engineName could not synthesize this script.") }
                    })
                    if (tts.synthesizeToFile(script, null, File(path), "clip") != TextToSpeech.SUCCESS)
                        finish("$engineName could not write the narration.")
                }
            } }, engine)
        }
    }

    @ReactMethod
    fun publish(path: String, name: String, promise: Promise) {
        worker.execute {
            try {
                val file = File(path).canonicalFile
                val projectRoot = File(context.filesDir, "clipai").canonicalPath
                require(file.path.startsWith(projectRoot + File.separator) && file.isFile)
                require(name.endsWith(".mp4") && File(name).name == name)
                if (Build.VERSION.SDK_INT >= 29) {
                    val resolver = context.contentResolver
                    val metadata = ContentValues().apply {
                        put(MediaStore.Video.Media.DISPLAY_NAME, name)
                        put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                        put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/ClipAI")
                        put(MediaStore.Video.Media.IS_PENDING, 1)
                    }
                    val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, metadata)
                        ?: error("Android could not create a Gallery entry.")
                    try {
                        val target = resolver.openOutputStream(uri) ?: error("Could not open the Gallery file.")
                        target.use { output -> file.inputStream().use { it.copyTo(output) } }
                        resolver.update(uri, ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }, null, null)
                        promise.resolve(uri.toString())
                    } catch (error: Exception) {
                        resolver.delete(uri, null, null)
                        throw error
                    }
                } else {
                    val folder = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "ClipAI")
                    folder.mkdirs()
                    var target = File(folder, name)
                    var suffix = 1
                    while (target.exists()) target = File(folder, name.removeSuffix(".mp4") + "_" + suffix++ + ".mp4")
                    file.copyTo(target)
                    MediaScannerConnection.scanFile(context, arrayOf(target.path), arrayOf("video/mp4")) { _, uri ->
                        if (uri == null) promise.reject("GALLERY", "The video was saved but Android could not index it.")
                        else promise.resolve(uri.toString())
                    }
                }
            } catch (error: Exception) {
                promise.reject("GALLERY", error)
            }
        }
    }

    @ReactMethod
    fun share(values: ReadableArray, promise: Promise) {
        val activity = currentActivity ?: return promise.reject("SHARE", "Open ClipAI to share videos.")
        activity.runOnUiThread {
            try {
                val uris = ArrayList<Uri>((0 until values.size()).map { Uri.parse(values.getString(it)) })
                require(uris.isNotEmpty() && uris.all { it.scheme == "content" })
                val intent = Intent(if (uris.size == 1) Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE).apply {
                    type = "video/mp4"
                    if (uris.size == 1) putExtra(Intent.EXTRA_STREAM, uris.first())
                    else putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
                    clipData = ClipData.newUri(context.contentResolver, "ClipAI video", uris.first())
                    uris.drop(1).forEach { clipData?.addItem(ClipData.Item(it)) }
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(Intent.createChooser(intent, "Share video"))
                promise.resolve(null)
            } catch (error: Exception) { promise.reject("SHARE", error) }
        }
    }

    @ReactMethod
    fun progress(label: String, percent: Int, promise: Promise) {
        try {
            val intent = Intent(context, ProcessingService::class.java).putExtra("label", label).putExtra("percent", percent)
            if (ProcessingService.active) context.startService(intent)
            else ContextCompat.startForegroundService(context, intent)
            promise.resolve(null)
        } catch (error: Exception) { promise.reject("PROCESSING", error) }
    }

    @ReactMethod
    fun stopProgress(promise: Promise) {
        context.stopService(Intent(context, ProcessingService::class.java))
        promise.resolve(null)
    }

    @ReactMethod
    fun faceCenter(paths: ReadableArray, promise: Promise) {
        worker.execute {
            try {
                val centers = mutableListOf<Double>()
                for (i in 0 until paths.size()) {
                    val path = paths.getString(i) ?: continue
                    val image = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply {
                        inPreferredConfig = Bitmap.Config.RGB_565
                    }) ?: continue
                    try {
                        if (image.width % 2 != 0 || image.config != Bitmap.Config.RGB_565) continue
                        val faces = arrayOfNulls<FaceDetector.Face>(3)
                        FaceDetector(image.width, image.height, faces.size).findFaces(image, faces)
                        val visible = faces.filterNotNull().filter { it.confidence() >= 0.45f }
                        if (visible.size > 1) {
                            promise.resolve(null)
                            return@execute
                        }
                        visible.firstOrNull()?.let {
                            val point = PointF()
                            it.getMidPoint(point)
                            centers.add((point.x / image.width).toDouble())
                        }
                    } finally { image.recycle() }
                }
                val ordered = centers.sorted()
                // Preserve the full composition for uncertain detections or shifting subjects.
                promise.resolve(if (ordered.size >= 2 && ordered.last() - ordered.first() < 0.24)
                    ordered[ordered.size / 2] else null)
            } catch (error: Exception) { promise.reject("FACE_DETECTION", error) }
        }
    }

    @ReactMethod
    fun fonts(promise: Promise) {
        promise.resolve("/system/fonts")
    }
}
