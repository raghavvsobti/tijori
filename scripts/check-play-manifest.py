"""Run on bundletool dump manifest output (not just app.json)."""
import sys
from xml.etree import ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
a = "{http://schemas.android.com/apk/res/android}"
blocked = {"android.permission.READ_SMS", "android.permission.RECEIVE_SMS",
           "android.permission.REQUEST_INSTALL_PACKAGES", "android.permission.READ_MEDIA_IMAGES",
           "android.permission.READ_MEDIA_VIDEO", "android.permission.READ_EXTERNAL_STORAGE",
           "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.SYSTEM_ALERT_WINDOW"}
permissions = {el.attrib.get(a+"name") for el in root if el.tag.startswith("uses-permission")}
assert not permissions & blocked, f"Restricted permissions: {permissions & blocked}"
app = root.find("application")
assert app is not None
assert app.attrib.get(a+"allowBackup") == "false", "Play ledger OS backup should be disabled"
names = {el.attrib.get(a+"name") for el in app if el.tag in {"receiver", "service"}}
assert not names & {"expo.modules.smsreader.BackgroundSmsReceiver",
                    "expo.modules.smsreader.UpiNotificationListener"}, "Automatic capture component present"
assert any(el.attrib.get(a+"name") == "tijori.playBuild" and el.attrib.get(a+"value") == "true"
           for el in app.findall("meta-data")), "Missing native Play guard"
assert any(el.attrib.get(a+"name") == "expo.modules.updates.ENABLED" and el.attrib.get(a+"value") == "false"
           for el in app.findall("meta-data")), "Expo OTA must be disabled"
assert not any(el.attrib.get(a+"scheme") == "tijori-test" for el in app.iter("data")), "Test deep-link scheme present"
assert root.attrib.get("package") == "com.tijori.app", "Unexpected package ID"
assert int(root.find("uses-sdk").attrib[a+"targetSdkVersion"]) >= 36, "Target API must be at least 36"
print("Play package, target SDK, native guard and restricted permission/component checks passed.")
