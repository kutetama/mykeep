package app.mykeep.translation

import android.content.Intent
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MykeepTranslationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MykeepTranslation")
    Function("start") { token: String ->
      val context = appContext.reactContext ?: return@Function false
      try {
        val intent = Intent(context, TranslationService::class.java).putExtra("token", token)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent)
        else context.startService(intent)
        // Reserve the token before onStartCommand runs, so JS can checkpoint immediately.
        TranslationService.requestedToken = token
        true
      } catch (_: Exception) { false }
    }
    Function("update") { token: String, message: String -> TranslationService.update(token, message) }
    Function("running") { token: String -> TranslationService.requestedToken == token }
    Function("finish") { token: String, completed: Int, failed: Int ->
      TranslationService.finish(token, completed, failed)
    }
  }
}
