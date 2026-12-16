// Launcher icon themes on Android. Each theme is an <activity-alias> of MainActivity with its own
// icon (drawn into the sms-reader module's res/ by scripts/app-icons.py). MainActivity keeps its
// deep links and file intents but stops being the launcher entry; one alias at a time is enabled
// and the app switches it (SmsReaderModule.setAppIcon).
const { withAndroidManifest } = require('expo/config-plugins');

const THEMES = ['gold', 'emerald', 'rose', 'platinum', 'midnight', 'royal'];
const DEFAULT = 'gold';

const isLauncher = (f) => (f.action ?? []).some((a) => a.$['android:name'] === 'android.intent.action.MAIN') && (f.category ?? []).some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER');

module.exports = function withAppIcons(config) {
  return withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application[0];
    const pkg = c.android?.package ?? config.android?.package;
    const main = app.activity.find((a) => a.$['android:name'] === '.MainActivity' || a.$['android:name'] === `${pkg}.MainActivity`);
    if (!main) throw new Error('app-icons: MainActivity not found');
    main['intent-filter'] = (main['intent-filter'] ?? []).filter((f) => !isLauncher(f));
    app['activity-alias'] = (app['activity-alias'] ?? []).filter((a) => !a.$['android:name'].startsWith(`${pkg}.Icon_`));
    for (const id of THEMES) {
      app['activity-alias'].push({
        $: {
          'android:name': `${pkg}.Icon_${id}`,
          'android:targetActivity': `${pkg}.MainActivity`,
          'android:enabled': id === DEFAULT ? 'true' : 'false',
          'android:exported': 'true',
          'android:icon': `@mipmap/tijori_icon_${id}`,
          'android:roundIcon': `@mipmap/tijori_icon_${id}`,
          'android:label': '@string/app_name',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }], category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }] }],
      });
    }
    return c;
  });
};
