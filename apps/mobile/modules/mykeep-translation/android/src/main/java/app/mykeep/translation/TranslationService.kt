package app.mykeep.translation

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

class TranslationService : HeadlessJsTaskService() {
  private var token = ""
  private val handler = Handler(Looper.getMainLooper())
  private val deadline = Runnable { shutdown() }
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val next = intent?.getStringExtra("token") ?: run { stopSelf(); return START_NOT_STICKY }
    token = next
    instance = this
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "번역 작업", NotificationManager.IMPORTANCE_LOW))
    }
    val notification = notification("번역 중", "다른 앱을 사용하거나 화면을 꺼도 번역을 이어갑니다.", true)
    if (Build.VERSION.SDK_INT >= 29) startForeground(ONGOING, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    else startForeground(ONGOING, notification)
    handler.removeCallbacks(deadline)
    handler.postDelayed(deadline, 30 * 60 * 1000L)
    super.onStartCommand(intent, flags, startId)
    // Do not restart inference or restore an old account after a killed process.
    return START_NOT_STICKY
  }
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
    HeadlessJsTaskConfig("MykeepTranslation", Arguments.createMap(), 30 * 60 * 1000L, true)

  private fun notification(title: String, message: String, ongoing: Boolean): Notification {
    val launch = packageManager.getLaunchIntentForPackage(packageName)!!
    val open = PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
    return builder.setSmallIcon(R.drawable.ic_mykeep_translation)
      .setContentTitle("mykeep · $title").setContentText(message.take(150))
      .setContentIntent(open).setOngoing(ongoing).setAutoCancel(!ongoing)
      .setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE)
      .build()
  }
  private fun shutdown() {
    if (requestedToken == token) requestedToken = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }
  override fun onTimeout(startId: Int, fgsType: Int) { shutdown() }
  override fun onDestroy() {
    handler.removeCallbacks(deadline)
    if (requestedToken == token) requestedToken = null
    if (instance === this) instance = null
    super.onDestroy()
  }
  companion object {
    private const val CHANNEL = "mykeep-translation"
    private const val ONGOING = 7211
    private const val FINISHED = 7212
    @Volatile var requestedToken: String? = null
    private var instance: TranslationService? = null
    fun update(token: String, message: String) {
      Handler(Looper.getMainLooper()).post {
        instance?.takeIf { it.token == token && requestedToken == token }?.let {
          it.getSystemService(NotificationManager::class.java).notify(ONGOING, it.notification("번역 중", message, true))
        }
      }
    }
    fun finish(token: String, completed: Int, failed: Int) {
      Handler(Looper.getMainLooper()).post {
        instance?.takeIf { it.token == token && requestedToken == token }?.let {
          if (completed + failed > 0 && (Build.VERSION.SDK_INT < 33 || it.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)) {
            val text = "완료 ${completed}개 · 다시 확인 ${failed}개. 앱에서 결과를 확인해 주세요."
            it.getSystemService(NotificationManager::class.java).notify(FINISHED, it.notification("번역 작업 완료", text, false))
          }
          it.shutdown()
        }
      }
    }
  }
}
