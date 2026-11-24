package com.spaci.storage

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class SpaciPackage : ReactPackage {
  @Deprecated("Legacy module registration; still supported through the interop layer.")
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(SpaciStorageModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<in Nothing, in Nothing>> = emptyList()
}
