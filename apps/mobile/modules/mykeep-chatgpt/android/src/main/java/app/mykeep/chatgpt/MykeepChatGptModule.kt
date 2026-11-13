package app.mykeep.chatgpt

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MykeepChatGptModule : Module() {
  private var callback: LoopbackCallback? = null

  override fun definition() = ModuleDefinition {
    Name("MykeepChatGpt")
    AsyncFunction("startCallback") { state: String, returnUri: String ->
      synchronized(this@MykeepChatGptModule) {
        callback?.close()
        callback = LoopbackCallback(state, returnUri, 600_000)
        callback!!.redirectUri()
      }
    }
    Function("callbackStatus") {
      synchronized(this@MykeepChatGptModule) { callback?.status() ?: "idle" }
    }
    Function("takeCallback") {
      synchronized(this@MykeepChatGptModule) {
        val result = callback?.result()
        callback?.close()
        callback = null
        result
      }
    }
    Function("cancelCallback") {
      synchronized(this@MykeepChatGptModule) {
        callback?.close()
        callback = null
      }
    }
    AsyncFunction("verifySignature") { input: String, signature: String, n: String, e: String ->
      RsaSignature.verify(input, signature, n, e)
    }
    OnDestroy {
      synchronized(this@MykeepChatGptModule) { callback?.close(); callback = null }
    }
  }
}
