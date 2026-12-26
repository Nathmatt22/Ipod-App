# WebView JavaScript bridge methods must keep their names.
-keepclassmembers class com.ipodclassic.launcher.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
