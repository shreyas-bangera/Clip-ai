package com.clipai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

class ProcessingService : Service() {
    companion object {
        @Volatile var active = false
        private const val channel = "clipai_processing"
        private const val notification = 19
    }
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager::class.java)
                .createNotificationChannel(NotificationChannel(channel, "Clip processing", NotificationManager.IMPORTANCE_LOW))
        }
        wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ClipAI:Render").apply {
            setReferenceCounted(false)
            acquire(6 * 60 * 60 * 1000L)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent == null) { stopSelf(); return START_NOT_STICKY }
        val percent = intent.getIntExtra("percent", 0).coerceIn(0, 100)
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, channel) else Notification.Builder(this)
        val pending = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val card = builder.setContentTitle("ClipAI is creating shorts")
            .setContentText(intent.getStringExtra("label") + " · " + percent + "%")
            .setSmallIcon(android.R.drawable.ic_media_play).setProgress(100, percent, false)
            .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(pending).build()
        if (active) getSystemService(NotificationManager::class.java).notify(notification, card)
        else {
            if (Build.VERSION.SDK_INT >= 35) startForeground(notification, card, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING)
            else if (Build.VERSION.SDK_INT >= 29) startForeground(notification, card, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            else startForeground(notification, card)
            active = true
        }
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        active = false
        wakeLock?.let { if (it.isHeld) it.release() }
        super.onDestroy()
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        stopSelf()
    }
}
