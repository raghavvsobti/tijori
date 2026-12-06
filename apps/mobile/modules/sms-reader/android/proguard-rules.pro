# PDFBox-Android: JPEG 2000 support is optional and not bundled.
-dontwarn com.gemalto.jp2.**
# PDFBox loads fonts, encodings and filters by name.
-keep class com.tom_roush.pdfbox.** { *; }
-keep class com.tom_roush.fontbox.** { *; }
-dontwarn com.tom_roush.**
