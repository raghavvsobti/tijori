# Tijori: how to ship changes

- Send every app change over the air. Put `[ota]` in the commit message and push to main.
- If OTA cannot deliver the change (native code, new native package, app.json native settings, or runtime version change), check that this repo is still public. Public repos build for free. Then push with `[apk]`, wait for the build, and send the APK to the owner.
- If the repo is private, ask the owner before building.
- Do not build the iOS IPA unless the owner asks.
- Commit as the owner only. No co-author lines or other trailers.
- The repo is public. Never commit real statements, keys or personal data.
