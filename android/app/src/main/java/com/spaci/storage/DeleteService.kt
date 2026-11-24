package com.spaci.storage

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.spaci.R

/** State shared between the delete worker (in the React module) and the foreground service. */
internal object DeleteBridge {
  const val CHANNEL = "spaci_delete"
  const val ONGOING_ID = 4101
  const val DONE_ID = 4102

  /** Set by the notification's Cancel action or by JS; the delete loop checks it. */
  @Volatile var cancel = false
  @Volatile var serviceActive = false

  private fun fmt(bytes: Long): String {
    if (bytes <= 0) return "0 B"
    val units = arrayOf("B", "KB", "MB", "GB", "TB")
    var v = bytes.toDouble()
    var i = 0
    while (v >= 1000 && i < units.size - 1) {
      v /= 1000
      i++
    }
    return if (i == 0 || v >= 100) "%.0f %s".format(v, units[i]) else "%.1f %s".format(v, units[i])
  }

  fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = ctx.getSystemService(NotificationManager::class.java)
      if (nm.getNotificationChannel(CHANNEL) == null) {
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL, "Delete progress", NotificationManager.IMPORTANCE_LOW).apply {
              description = "Shows progress while Spaci deletes files in the background"
              setShowBadge(false)
            })
      }
    }
  }

  private fun openAppIntent(ctx: Context): PendingIntent? {
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    return PendingIntent.getActivity(
        ctx, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  fun buildOngoing(
      ctx: Context,
      title: String,
      text: String,
      percent: Int,
      indeterminate: Boolean,
  ): Notification {
    val cancelIntent =
        PendingIntent.getService(
            ctx,
            1,
            Intent(ctx, DeleteService::class.java).setAction(DeleteService.ACTION_CANCEL),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    return NotificationCompat.Builder(ctx, CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_spaci)
        .setContentTitle(title)
        .setContentText(text)
        .setContentIntent(openAppIntent(ctx))
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setProgress(100, percent, indeterminate)
        .addAction(0, "Cancel", cancelIntent)
        .build()
  }

  @SuppressLint("MissingPermission")
  private fun post(ctx: Context, id: Int, n: Notification) {
    try {
      NotificationManagerCompat.from(ctx).notify(id, n)
    } catch (e: SecurityException) {
      // Notifications are blocked; the service still keeps the delete alive.
    }
  }

  fun update(ctx: Context, files: Long, totalFiles: Long, bytes: Long, totalBytes: Long) {
    val known = totalBytes > 0
    val pct = if (known) ((bytes * 100) / totalBytes).toInt().coerceIn(0, 100) else 0
    val text =
        if (totalFiles > 0) "$files of $totalFiles files · ${fmt(bytes)} freed"
        else "$files files · ${fmt(bytes)} freed"
    post(
        ctx,
        ONGOING_ID,
        buildOngoing(ctx, if (known) "Deleting… $pct%" else "Deleting…", text, pct, !known))
  }

  fun finish(ctx: Context, files: Long, bytes: Long, failed: Long, cancelled: Boolean) {
    val title = if (cancelled) "Delete stopped" else "Delete finished"
    val text =
        "Freed ${fmt(bytes)} · $files files" + if (failed > 0) " · $failed could not be deleted" else ""
    val n =
        NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_spaci)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openAppIntent(ctx))
            .setAutoCancel(true)
            .build()
    post(ctx, DONE_ID, n)
  }
}

/**
 * Foreground service that exists only to keep Spaci's process (and a CPU wake lock) alive while a
 * long delete runs, with a live progress notification. The delete itself runs in the React module.
 */
class DeleteService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_CANCEL) {
      DeleteBridge.cancel = true
      return START_NOT_STICKY
    }
    DeleteBridge.ensureChannel(this)
    val n = DeleteBridge.buildOngoing(this, "Deleting…", "Preparing…", 0, true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(DeleteBridge.ONGOING_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(DeleteBridge.ONGOING_ID, n)
    }
    if (wakeLock == null) {
      val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
      wakeLock =
          pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "spaci:delete").apply {
            // Safety net so a bug can never hold the CPU awake forever.
            acquire(6 * 60 * 60 * 1000L)
          }
    }
    DeleteBridge.serviceActive = true
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    DeleteBridge.serviceActive = false
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    super.onDestroy()
  }

  companion object {
    const val ACTION_CANCEL = "com.spaci.storage.CANCEL_DELETE"
  }
}
