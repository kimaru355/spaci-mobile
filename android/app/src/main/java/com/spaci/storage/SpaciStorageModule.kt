package com.spaci.storage

import android.app.AppOpsManager
import android.app.usage.StorageStatsManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Process
import android.os.StatFs
import android.os.storage.StorageManager
import android.provider.Settings
import android.webkit.MimeTypeMap
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

/** One indexed file. Kept tiny: a full-phone scan can hold 200k+ of these. */
internal class Entry(
    @JvmField val path: String,
    @JvmField val size: Long,
    @JvmField val modified: Long,
    @JvmField val category: String,
    @JvmField val inAndroid: Boolean,
) {
  val name: String
    get() = path.substring(path.lastIndexOf('/') + 1)

  val parent: String
    get() = path.substring(0, path.lastIndexOf('/'))

  val ext: String
    get() = name.substringAfterLast('.', "").lowercase()
}

internal object Cat {
  const val IMAGES = "images"
  const val VIDEO = "video"
  const val AUDIO = "audio"
  const val PDF = "pdf"
  const val DOCUMENTS = "documents"
  const val APKS = "apks"
  const val ARCHIVES = "archives"
  const val OTHER = "other"

  val ALL = listOf(IMAGES, VIDEO, AUDIO, PDF, DOCUMENTS, APKS, ARCHIVES, OTHER)

  private val byExt = HashMap<String, String>().apply {
    fun add(cat: String, vararg exts: String) = exts.forEach { put(it, cat) }
    add(IMAGES, "jpg", "jpeg", "png", "gif", "webp", "bmp", "heic", "heif", "svg", "dng", "raw",
        "tif", "tiff", "ico")
    add(VIDEO, "mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "3gp", "m4v", "mpg", "mpeg")
    add(AUDIO, "mp3", "m4a", "aac", "wav", "flac", "ogg", "opus", "wma", "amr", "mid", "midi")
    add(PDF, "pdf")
    add(DOCUMENTS, "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "rtf", "odt", "ods", "odp",
        "csv", "epub", "md")
    add(APKS, "apk", "xapk", "apks", "apkm", "aab")
    add(ARCHIVES, "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "tgz", "iso")
  }

  fun of(ext: String): String = byExt[ext] ?: OTHER
}

private class Bucket(val key: String, val label: String)

private val SIZE_BUCKETS =
    listOf(
        Bucket("s6", "Over 1 GB"),
        Bucket("s5", "500 MB – 1 GB"),
        Bucket("s4", "100 – 500 MB"),
        Bucket("s3", "10 – 100 MB"),
        Bucket("s2", "1 – 10 MB"),
        Bucket("s1", "Under 1 MB"),
    )

private fun sizeBucket(size: Long): Bucket =
    when {
      size >= 1_000_000_000L -> SIZE_BUCKETS[0]
      size >= 500_000_000L -> SIZE_BUCKETS[1]
      size >= 100_000_000L -> SIZE_BUCKETS[2]
      size >= 10_000_000L -> SIZE_BUCKETS[3]
      size >= 1_000_000L -> SIZE_BUCKETS[4]
      else -> SIZE_BUCKETS[5]
    }

private const val DAY_MS = 86_400_000L

private val AGE_BUCKETS =
    listOf(
        Bucket("a0", "Last 30 days"),
        Bucket("a1", "1 – 6 months ago"),
        Bucket("a2", "6 – 12 months ago"),
        Bucket("a3", "1 – 2 years ago"),
        Bucket("a4", "Over 2 years ago"),
    )

private fun ageBucket(modified: Long, now: Long): Bucket {
  val days = if (modified <= 0) Long.MAX_VALUE else (now - modified) / DAY_MS
  return when {
    days <= 30 -> AGE_BUCKETS[0]
    days <= 180 -> AGE_BUCKETS[1]
    days <= 365 -> AGE_BUCKETS[2]
    days <= 730 -> AGE_BUCKETS[3]
    else -> AGE_BUCKETS[4]
  }
}

private class Row(val map: WritableMap, val bytes: Long)

private fun ReadableMap.str(key: String): String? =
    if (hasKey(key) && !isNull(key)) getString(key) else null

private fun ReadableMap.int(key: String, def: Int): Int =
    if (hasKey(key) && !isNull(key)) getInt(key) else def

private fun ReadableMap.bool(key: String, def: Boolean): Boolean =
    if (hasKey(key) && !isNull(key)) getBoolean(key) else def

class SpaciStorageModule(private val rc: ReactApplicationContext) :
    ReactContextBaseJavaModule(rc) {

  override fun getName(): String = "SpaciStorage"

  private val pool = Executors.newCachedThreadPool()
  private val root: String = Environment.getExternalStorageDirectory().absolutePath
  private val androidDir: String = "$root/Android"

  // The in-memory file index. Replaced wholesale (copy-on-write) so readers never see a partial list.
  @Volatile private var entries: List<Entry> = emptyList()
  @Volatile private var androidScanned = false
  @Volatile private var restrictedRoot = 0
  @Volatile private var restrictedAndroid = 0
  @Volatile private var scanning = false
  private val lock = Any()

  private val progressFiles = AtomicLong()
  private val progressBytes = AtomicLong()
  @Volatile private var progressPath = ""

  private inline fun bg(promise: Promise, crossinline body: () -> Any?) {
    pool.execute {
      try {
        promise.resolve(body())
      } catch (t: Throwable) {
        promise.reject("E_SPACI", t.message ?: t.toString(), t)
      }
    }
  }

  // ---------------------------------------------------------------- permissions

  @ReactMethod
  fun hasStorageAccess(promise: Promise) {
    val ok =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          Environment.isExternalStorageManager()
        } else {
          ContextCompat.checkSelfPermission(
              rc, android.Manifest.permission.READ_EXTERNAL_STORAGE) ==
              PackageManager.PERMISSION_GRANTED
        }
    promise.resolve(ok)
  }

  @ReactMethod
  fun openStorageAccessSettings(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        try {
          launch(
              Intent(
                  Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                  Uri.parse("package:${rc.packageName}")))
        } catch (e: ActivityNotFoundException) {
          launch(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
        }
      } else {
        launch(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${rc.packageName}")))
      }
      promise.resolve(null)
    } catch (t: Throwable) {
      promise.reject("E_SPACI", t.message, t)
    }
  }

  private fun hasUsage(): Boolean {
    val ops = rc.getSystemService(AppOpsManager::class.java) ?: return false
    val mode =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          ops.unsafeCheckOpNoThrow(
              AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), rc.packageName)
        } else {
          @Suppress("DEPRECATION")
          ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), rc.packageName)
        }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  @ReactMethod
  fun hasUsageAccess(promise: Promise) {
    promise.resolve(hasUsage())
  }

  @ReactMethod
  fun openUsageAccessSettings(promise: Promise) {
    try {
      launch(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
      promise.resolve(null)
    } catch (t: Throwable) {
      promise.reject("E_SPACI", t.message, t)
    }
  }

  private fun launch(intent: Intent) {
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    rc.startActivity(intent)
  }

  // ---------------------------------------------------------------- device + scanning

  @ReactMethod
  fun getDeviceStorage(promise: Promise) {
    bg(promise) {
      val fs = StatFs(root)
      val total = fs.blockCountLong * fs.blockSizeLong
      val free = fs.availableBlocksLong * fs.blockSizeLong
      Arguments.createMap().apply {
        putString("root", root)
        putDouble("total", total.toDouble())
        putDouble("free", free.toDouble())
        putDouble("used", (total - free).toDouble())
      }
    }
  }

  @ReactMethod
  fun getScanProgress(promise: Promise) {
    promise.resolve(
        Arguments.createMap().apply {
          putBoolean("scanning", scanning)
          putDouble("files", progressFiles.get().toDouble())
          putDouble("bytes", progressBytes.get().toDouble())
          putString("path", progressPath)
        })
  }

  /** Iterative walk (no recursion, depth-capped so symlink loops cannot hang). Returns the number of unreadable folders. */
  private fun walk(start: File, out: ArrayList<Entry>, inAndroid: Boolean, skipTopLevel: String?): Int {
    var restricted = 0
    val dirs = ArrayList<File>()
    val depths = ArrayList<Int>()
    dirs.add(start)
    depths.add(0)
    while (dirs.isNotEmpty()) {
      val last = dirs.size - 1
      val dir = dirs.removeAt(last)
      val depth = depths.removeAt(last)
      progressPath = dir.path
      val children = dir.listFiles()
      if (children == null) {
        restricted++
        continue
      }
      val isStart = depth == 0
      for (f in children) {
        if (isStart && skipTopLevel != null && f.name == skipTopLevel) continue
        if (f.isDirectory) {
          if (depth < 40) {
            dirs.add(f)
            depths.add(depth + 1)
          }
        } else {
          val len = f.length()
          val name = f.name
          out.add(
              Entry(f.path, len, f.lastModified(), Cat.of(name.substringAfterLast('.', "").lowercase()), inAndroid))
          progressFiles.incrementAndGet()
          progressBytes.addAndGet(len)
        }
      }
    }
    return restricted
  }

  private fun scanSummary(files: Int, bytes: Long, restricted: Int): WritableMap =
      Arguments.createMap().apply {
        putInt("files", files)
        putDouble("bytes", bytes.toDouble())
        putInt("restrictedFolders", restricted)
      }

  /** Scans all of shared storage except the Android folder. */
  @ReactMethod
  fun scan(promise: Promise) {
    if (scanning) {
      promise.reject("E_BUSY", "A scan is already running")
      return
    }
    scanning = true
    progressFiles.set(0)
    progressBytes.set(0)
    progressPath = ""
    bg(promise) {
      try {
        val out = ArrayList<Entry>(100_000)
        val restricted = walk(File(root), out, false, "Android")
        var bytes = 0L
        for (e in out) bytes += e.size
        synchronized(lock) {
          val keep = entries.filter { it.inAndroid }
          out.addAll(keep)
          entries = out
          restrictedRoot = restricted
        }
        scanSummary(out.size, bytes, restricted)
      } finally {
        scanning = false
      }
    }
  }

  /** Scans /Android only when the user asks: it is huge and slow. */
  @ReactMethod
  fun scanAndroidFolder(promise: Promise) {
    if (scanning) {
      promise.reject("E_BUSY", "A scan is already running")
      return
    }
    scanning = true
    progressFiles.set(0)
    progressBytes.set(0)
    progressPath = ""
    bg(promise) {
      try {
        val out = ArrayList<Entry>()
        val restricted = walk(File(androidDir), out, true, null)
        var bytes = 0L
        for (e in out) bytes += e.size
        synchronized(lock) {
          val merged = ArrayList<Entry>(entries.size + out.size)
          for (e in entries) if (!e.inAndroid) merged.add(e)
          merged.addAll(out)
          entries = merged
          androidScanned = true
          restrictedAndroid = restricted
        }
        scanSummary(out.size, bytes, restricted)
      } finally {
        scanning = false
      }
    }
  }

  // ---------------------------------------------------------------- breakdowns & queries

  @ReactMethod
  fun getFolderBreakdown(path: String?, promise: Promise) {
    bg(promise) {
      val base = (if (path.isNullOrBlank()) root else path).trimEnd('/')
      val prefix = "$base/"
      val folders = HashMap<String, LongArray>()
      val direct = ArrayList<Entry>()
      var total = 0L
      var count = 0
      var directBytes = 0L
      for (e in entries) {
        if (!e.path.startsWith(prefix)) continue
        total += e.size
        count++
        val slash = e.path.indexOf('/', prefix.length)
        if (slash < 0) {
          direct.add(e)
          directBytes += e.size
        } else {
          val n = e.path.substring(prefix.length, slash)
          val a = folders.getOrPut(n) { LongArray(2) }
          a[0] += e.size
          a[1]++
        }
      }

      val rows = ArrayList<Row>()
      for ((n, a) in folders) {
        rows.add(
            Row(
                Arguments.createMap().apply {
                  putString("name", n)
                  putString("path", prefix + n)
                  putDouble("bytes", a[0].toDouble())
                  putInt("files", a[1].toInt())
                  putBoolean("isDir", true)
                  putBoolean("notScanned", false)
                },
                a[0]))
      }
      if (base == root && !androidScanned && !folders.containsKey("Android")) {
        rows.add(
            Row(
                Arguments.createMap().apply {
                  putString("name", "Android")
                  putString("path", androidDir)
                  putDouble("bytes", 0.0)
                  putInt("files", 0)
                  putBoolean("isDir", true)
                  putBoolean("notScanned", true)
                },
                0L))
      }
      for (e in direct.sortedByDescending { it.size }.take(30)) {
        rows.add(
            Row(
                Arguments.createMap().apply {
                  putString("name", e.name)
                  putString("path", e.path)
                  putDouble("bytes", e.size.toDouble())
                  putInt("files", 1)
                  putBoolean("isDir", false)
                  putBoolean("notScanned", false)
                  putString("category", e.category)
                  putDouble("modified", e.modified.toDouble())
                },
                e.size))
      }
      rows.sortByDescending { it.bytes }

      val children: WritableArray = Arguments.createArray()
      for (r in rows) children.pushMap(r.map)

      val inAndroid = base == androidDir || base.startsWith("$androidDir/")
      Arguments.createMap().apply {
        putString("path", base)
        putString("name", if (base == root) "Internal storage" else base.substring(base.lastIndexOf('/') + 1))
        putString("parent", if (base == root) null else base.substring(0, base.lastIndexOf('/')))
        putDouble("totalBytes", total.toDouble())
        putInt("totalFiles", count)
        putInt("directFiles", direct.size)
        putDouble("directBytes", directBytes.toDouble())
        putBoolean("androidScanned", androidScanned)
        putInt("restrictedFolders", if (inAndroid) restrictedAndroid else restrictedRoot)
        putArray("children", children)
      }
    }
  }

  @ReactMethod
  fun getCategoryTotals(promise: Promise) {
    bg(promise) {
      val counts = HashMap<String, LongArray>()
      for (e in entries) {
        val a = counts.getOrPut(e.category) { LongArray(2) }
        a[0]++
        a[1] += e.size
      }
      val out = Arguments.createArray()
      for (c in Cat.ALL) {
        val a = counts[c] ?: LongArray(2)
        out.pushMap(
            Arguments.createMap().apply {
              putString("category", c)
              putDouble("files", a[0].toDouble())
              putDouble("bytes", a[1].toDouble())
            })
      }
      out
    }
  }

  private fun keyOf(groupBy: String, e: Entry, now: Long): String =
      when (groupBy) {
        "folder" -> e.parent
        "size" -> sizeBucket(e.size).key
        "age" -> ageBucket(e.modified, now).key
        "type" -> e.ext.ifEmpty { "(none)" }
        else -> ""
      }

  private fun filtered(opt: ReadableMap): List<Entry> {
    val cat = opt.str("category")
    val under = opt.str("underPath")?.trimEnd('/')?.plus("/")
    val q = opt.str("search")?.lowercase()
    val gb = opt.str("groupBy")
    val gk = opt.str("groupKey")
    val now = System.currentTimeMillis()
    val filterGroup = gb != null && gk != null
    return entries.filter { e ->
      (cat == null || cat == "all" || e.category == cat) &&
          (under == null || e.path.startsWith(under)) &&
          (q.isNullOrEmpty() || e.name.lowercase().contains(q)) &&
          (!filterGroup || keyOf(gb!!, e, now) == gk)
    }
  }

  @ReactMethod
  fun groupFiles(opt: ReadableMap, promise: Promise) {
    bg(promise) {
      val groupBy = opt.str("groupBy") ?: "folder"
      val now = System.currentTimeMillis()
      // Same filter as queryFiles, but without any group restriction.
      val cat = opt.str("category")
      val groups = HashMap<String, LongArray>()
      for (e in entries) {
        if (cat != null && cat != "all" && e.category != cat) continue
        val a = groups.getOrPut(keyOf(groupBy, e, now)) { LongArray(2) }
        a[0]++
        a[1] += e.size
      }

      fun labelFor(key: String): String =
          when (groupBy) {
            "folder" -> key.removePrefix(root).ifEmpty { "/" }
            "size" -> SIZE_BUCKETS.first { it.key == key }.label
            "age" -> AGE_BUCKETS.first { it.key == key }.label
            else -> if (key == "(none)") "No extension" else ".$key"
          }

      val order: List<String> =
          when (groupBy) {
            "size" -> SIZE_BUCKETS.map { it.key }.filter { groups.containsKey(it) }
            "age" -> AGE_BUCKETS.map { it.key }.filter { groups.containsKey(it) }
            else -> groups.entries.sortedByDescending { it.value[1] }.map { it.key }.take(500)
          }

      val out = Arguments.createArray()
      for (k in order) {
        val a = groups[k] ?: continue
        out.pushMap(
            Arguments.createMap().apply {
              putString("key", k)
              putString("label", labelFor(k))
              putDouble("files", a[0].toDouble())
              putDouble("bytes", a[1].toDouble())
            })
      }
      out
    }
  }

  @ReactMethod
  fun queryFiles(opt: ReadableMap, promise: Promise) {
    bg(promise) {
      val list = filtered(opt)
      val sortBy = opt.str("sortBy") ?: "size"
      val asc = opt.bool("ascending", false)
      val limit = opt.int("limit", 200)
      val offset = opt.int("offset", 0)

      var bytes = 0L
      for (e in list) bytes += e.size

      val sorted =
          when (sortBy) {
            "date" -> if (asc) list.sortedBy { it.modified } else list.sortedByDescending { it.modified }
            "name" ->
                if (asc) list.sortedBy { it.name.lowercase() } else list.sortedByDescending { it.name.lowercase() }
            else -> if (asc) list.sortedBy { it.size } else list.sortedByDescending { it.size }
          }

      val files = Arguments.createArray()
      for (e in sorted.drop(offset).take(limit)) {
        files.pushMap(
            Arguments.createMap().apply {
              putString("path", e.path)
              putString("name", e.name)
              putString("folder", e.parent.removePrefix(root).ifEmpty { "/" })
              putDouble("size", e.size.toDouble())
              putDouble("modified", e.modified.toDouble())
              putString("category", e.category)
            })
      }
      Arguments.createMap().apply {
        putInt("total", list.size)
        putDouble("bytes", bytes.toDouble())
        putArray("files", files)
      }
    }
  }

  // ---------------------------------------------------------------- deleting, updating & opening

  // ---- delete (files and whole folders, with progress) ----

  private val delFiles = AtomicLong()
  private val delBytes = AtomicLong()
  private val delFailed = AtomicLong()
  @Volatile private var delTotalFiles = 0L
  @Volatile private var delTotalBytes = 0L
  @Volatile private var delRunning = false
  // Shared with the notification's Cancel action.
  private var delCancel: Boolean
    get() = DeleteBridge.cancel
    set(v) {
      DeleteBridge.cancel = v
    }
  @Volatile private var delPath = ""

  /** Only paths strictly inside shared storage; never the Android folder itself or the root. */
  private fun isSafeTarget(f: File): Boolean {
    val p = f.absolutePath
    return p.startsWith("$root/") && !p.contains("/../") && p != androidDir
  }

  private fun deleteTree(top: File, removed: HashSet<String>) {
    val dirs = ArrayList<File>()
    val pending = ArrayList<File>()
    pending.add(top)
    while (pending.isNotEmpty() && !delCancel) {
      val dir = pending.removeAt(pending.size - 1)
      dirs.add(dir)
      val children = dir.listFiles() ?: continue
      for (c in children) {
        if (delCancel) break
        if (c.isDirectory) {
          // Never follow a symlinked folder out of the tree: just remove the link.
          if (c.canonicalPath != c.absolutePath) {
            if (c.delete()) delFiles.incrementAndGet() else delFailed.incrementAndGet()
          } else {
            pending.add(c)
          }
        } else {
          val len = c.length()
          delPath = c.path
          if (c.delete()) {
            delFiles.incrementAndGet()
            delBytes.addAndGet(len)
            removed.add(c.path)
          } else {
            delFailed.incrementAndGet()
          }
        }
      }
    }
    if (!delCancel) {
      // Children first; folders that still hold something simply stay.
      for (i in dirs.indices.reversed()) dirs[i].delete()
    }
  }

  @ReactMethod
  fun startDelete(paths: ReadableArray, promise: Promise) {
    if (delRunning) {
      promise.reject("E_BUSY", "A delete is already running")
      return
    }
    val targets = ArrayList<String>()
    for (i in 0 until paths.size()) paths.getString(i)?.let { targets.add(it) }
    delRunning = true
    delCancel = false
    delFiles.set(0)
    delBytes.set(0)
    delFailed.set(0)
    delTotalFiles = 0
    delTotalBytes = 0
    delPath = ""
    // While "keep awake" is on, mirror progress into the foreground notification.
    pool.execute {
      try {
        while (delRunning) {
          if (DeleteBridge.serviceActive) {
            DeleteBridge.update(rc, delFiles.get(), delTotalFiles, delBytes.get(), delTotalBytes)
          }
          Thread.sleep(700)
        }
      } catch (e: InterruptedException) {
        // Stopping.
      }
    }
    bg(promise) {
      try {
        val valid = ArrayList<File>()
        for (p in targets) {
          val f = File(p)
          if (f.exists() && isSafeTarget(f)) valid.add(f) else delFailed.incrementAndGet()
        }
        // Estimate the work from the index so the UI can show a real percentage.
        val prefixes = valid.filter { it.isDirectory }.map { it.absolutePath + "/" }
        var tf = 0L
        var tb = 0L
        if (prefixes.isNotEmpty()) {
          for (e in entries) {
            if (prefixes.any { e.path.startsWith(it) }) {
              tf++
              tb += e.size
            }
          }
        }
        for (f in valid) {
          if (f.isFile) {
            tf++
            tb += f.length()
          }
        }
        delTotalFiles = tf
        delTotalBytes = tb

        val removed = HashSet<String>()
        for (f in valid) {
          if (delCancel) break
          if (f.isDirectory) {
            deleteTree(f, removed)
          } else {
            val len = f.length()
            delPath = f.path
            if (f.delete()) {
              delFiles.incrementAndGet()
              delBytes.addAndGet(len)
              removed.add(f.path)
            } else {
              delFailed.incrementAndGet()
            }
          }
        }
        synchronized(lock) { entries = entries.filter { !removed.contains(it.path) } }
        Arguments.createMap().apply {
          putDouble("deleted", delFiles.get().toDouble())
          putDouble("failed", delFailed.get().toDouble())
          putDouble("freed", delBytes.get().toDouble())
          putBoolean("cancelled", delCancel)
        }
      } finally {
        delRunning = false
        if (DeleteBridge.serviceActive) {
          rc.stopService(Intent(rc, DeleteService::class.java))
          DeleteBridge.finish(rc, delFiles.get(), delBytes.get(), delFailed.get(), delCancel)
        }
      }
    }
  }

  /** Foreground service + wake lock + live notification so a long delete survives leaving the app. */
  @ReactMethod
  fun setBackgroundMode(on: Boolean, promise: Promise) {
    try {
      val svc = Intent(rc, DeleteService::class.java)
      if (on) ContextCompat.startForegroundService(rc, svc) else rc.stopService(svc)
      promise.resolve(null)
    } catch (t: Throwable) {
      promise.reject("E_SPACI", t.message, t)
    }
  }

  @ReactMethod
  fun getDeleteProgress(promise: Promise) {
    promise.resolve(
        Arguments.createMap().apply {
          putBoolean("running", delRunning)
          putDouble("files", delFiles.get().toDouble())
          putDouble("bytes", delBytes.get().toDouble())
          putDouble("failed", delFailed.get().toDouble())
          putDouble("totalFiles", delTotalFiles.toDouble())
          putDouble("totalBytes", delTotalBytes.toDouble())
          putString("path", delPath)
        })
  }

  @ReactMethod
  fun cancelDelete(promise: Promise) {
    delCancel = true
    promise.resolve(null)
  }

  @ReactMethod
  fun setKeepScreenOn(on: Boolean, promise: Promise) {
    val act = rc.currentActivity
    if (act == null) {
      promise.resolve(null)
      return
    }
    act.runOnUiThread {
      if (on) act.window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else act.window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    promise.resolve(null)
  }

  // ---- self update ----

  private val dlDone = AtomicLong()
  @Volatile private var dlTotal = 0L
  @Volatile private var dlState = "idle" // idle | downloading | verifying | done | error
  @Volatile private var dlCancel = false

  private fun updateDir() = File(rc.cacheDir, "updates")

  @ReactMethod
  fun getDownloadProgress(promise: Promise) {
    promise.resolve(
        Arguments.createMap().apply {
          putString("state", dlState)
          putDouble("done", dlDone.get().toDouble())
          putDouble("total", dlTotal.toDouble())
        })
  }

  @ReactMethod
  fun cancelDownload(promise: Promise) {
    dlCancel = true
    promise.resolve(null)
  }

  @ReactMethod
  fun downloadUpdate(url: String, sha256: String?, promise: Promise) {
    if (dlState == "downloading" || dlState == "verifying") {
      promise.reject("E_BUSY", "A download is already running")
      return
    }
    dlState = "downloading"
    dlCancel = false
    dlDone.set(0)
    dlTotal = 0
    bg(promise) {
      try {
        require(url.startsWith("https://")) { "Update URL must be https" }
        val dir = updateDir()
        dir.deleteRecursively()
        dir.mkdirs()
        val target = File(dir, "spaci-update.apk")
        val conn = java.net.URL(url).openConnection() as java.net.HttpURLConnection
        conn.connectTimeout = 15_000
        conn.readTimeout = 30_000
        try {
          if (conn.responseCode != 200) throw java.io.IOException("Server returned ${conn.responseCode}")
          dlTotal = conn.contentLengthLong
          val md = java.security.MessageDigest.getInstance("SHA-256")
          conn.inputStream.use { input ->
            target.outputStream().use { output ->
              val buf = ByteArray(64 * 1024)
              while (true) {
                if (dlCancel) throw java.io.IOException("Cancelled")
                val n = input.read(buf)
                if (n < 0) break
                output.write(buf, 0, n)
                md.update(buf, 0, n)
                dlDone.addAndGet(n.toLong())
              }
            }
          }
          dlState = "verifying"
          val actual = md.digest().joinToString("") { "%02x".format(it) }
          if (!sha256.isNullOrBlank() && !actual.equals(sha256.trim(), ignoreCase = true)) {
            target.delete()
            throw java.io.IOException("Checksum mismatch, the download is corrupted")
          }
        } finally {
          conn.disconnect()
        }
        dlState = "done"
        Arguments.createMap().apply {
          putString("path", target.absolutePath)
          putDouble("size", target.length().toDouble())
        }
      } catch (t: Throwable) {
        dlState = "error"
        updateDir().deleteRecursively()
        throw t
      }
    }
  }

  @ReactMethod
  fun canInstallApks(promise: Promise) {
    promise.resolve(
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || rc.packageManager.canRequestPackageInstalls())
  }

  @ReactMethod
  fun openInstallSettings(promise: Promise) {
    try {
      launch(
          Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${rc.packageName}")))
      promise.resolve(null)
    } catch (t: Throwable) {
      promise.reject("E_SPACI", t.message, t)
    }
  }

  @ReactMethod
  fun installApk(path: String, promise: Promise) {
    try {
      val f = File(path)
      if (!f.absolutePath.startsWith(updateDir().absolutePath + "/")) {
        throw IllegalArgumentException("Not an update file")
      }
      val uri = FileProvider.getUriForFile(rc, "${rc.packageName}.fileprovider", f)
      launch(
          Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          })
      promise.resolve(null)
    } catch (t: Throwable) {
      promise.reject("E_SPACI", t.message, t)
    }
  }

  @ReactMethod
  fun openFile(path: String, promise: Promise) {
    try {
      val f = File(path)
      val uri = FileProvider.getUriForFile(rc, "${rc.packageName}.fileprovider", f)
      val ext = f.name.substringAfterLast('.', "").lowercase()
      val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "*/*"
      launch(
          Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          })
      promise.resolve(null)
    } catch (e: ActivityNotFoundException) {
      promise.reject("E_NO_APP", "No app can open this file")
    } catch (t: Throwable) {
      promise.reject("E_SPACI", t.message, t)
    }
  }

  // ---------------------------------------------------------------- apps

  @ReactMethod
  fun getInstalledApps(promise: Promise) {
    bg(promise) {
      val pm = rc.packageManager
      val usage = hasUsage()
      val stats =
          if (usage && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
              rc.getSystemService(StorageStatsManager::class.java)
          else null
      val out = Arguments.createArray()
      for (ai in pm.getInstalledApplications(0)) {
        var apk = 0L
        var data = 0L
        var cache = 0L
        var detailed = false
        if (stats != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          try {
            val st =
                stats.queryStatsForPackage(StorageManager.UUID_DEFAULT, ai.packageName, Process.myUserHandle())
            apk = st.appBytes
            cache = st.cacheBytes
            data = (st.dataBytes - st.cacheBytes).coerceAtLeast(0L)
            detailed = true
          } catch (e: Exception) {
            // No stats for this package (e.g. work profile); fall back to APK size below.
          }
        }
        if (!detailed) {
          apk = File(ai.sourceDir).length()
          ai.splitSourceDirs?.forEach { apk += File(it).length() }
        }
        val system =
            (ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0 &&
                (ai.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0
        out.pushMap(
            Arguments.createMap().apply {
              putString("packageName", ai.packageName)
              putString("label", pm.getApplicationLabel(ai).toString())
              putDouble("appBytes", apk.toDouble())
              putDouble("dataBytes", data.toDouble())
              putDouble("cacheBytes", cache.toDouble())
              putDouble("totalBytes", (apk + data + cache).toDouble())
              putBoolean("system", system)
              putBoolean("detailed", detailed)
            })
      }
      out
    }
  }

  @ReactMethod
  fun openAppSettings(packageName: String, promise: Promise) {
    try {
      launch(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
      promise.resolve(null)
    } catch (t: Throwable) {
      promise.reject("E_SPACI", t.message, t)
    }
  }

  @ReactMethod
  fun uninstallApp(packageName: String, promise: Promise) {
    try {
      launch(Intent(Intent.ACTION_DELETE, Uri.parse("package:$packageName")))
      promise.resolve(null)
    } catch (t: Throwable) {
      promise.reject("E_SPACI", t.message, t)
    }
  }
}
