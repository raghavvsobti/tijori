# Tijori: how to ship changes

- Send every app change over the air. Put `[ota]` in the commit message and push to main.
- If OTA cannot deliver the change (native code, new native package, app.json native settings, or runtime version change), check that this repo is still public. Public repos build for free. Then push with `[apk]`, wait for the build, and send the APK to the owner.
- If the repo is private, ask the owner before building.
- Do not build the iOS IPA unless the owner asks.
- Commit as the owner only. No co-author lines or other trailers.
- The repo is public. Never commit real statements, keys or personal data.

## Website download links

The website must always offer the newest app. `apps/mobile/public/welcome/download.js` is the only place that holds download addresses.

- Every download button has `data-download="<name>"`, with a matching entry in `apps/mobile/public/welcome/download.js`. Never write an address with a version or build number into a page.
- The page looks up the newest `apk-N` release on GitHub at each visit. A new build needs no website change.
- If you change a release tag, a file name or where a workflow publishes builds, change `apps/mobile/public/welcome/download.js` in the same commit.
- To pin a build or move to a store, set `url` for that entry.
- After a release, open the site and check that the button downloads the new build.
