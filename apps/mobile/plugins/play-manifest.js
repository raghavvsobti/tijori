// The SMS-reader library also contributes a manifest. Strip its capture components in this flavor
// (not the entire module: reminders, widgets, document OCR and sharing remain available).
const { withAndroidManifest } = require('expo/config-plugins');
module.exports = function withPlayManifest(config) {
  return withAndroidManifest(config, c => {
    const m = c.modResults.manifest;
    m.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const app = m.application[0];
    for (const [kind, name] of [
      ['receiver', 'expo.modules.smsreader.BackgroundSmsReceiver'],
      ['service', 'expo.modules.smsreader.UpiNotificationListener'],
    ]) {
      app[kind] = (app[kind] ?? []).filter(x => x.$['android:name'] !== name);
      app[kind].push({ $: { 'android:name': name, 'tools:node': 'remove' } });
    }
    app['meta-data'] = (app['meta-data'] ?? []).filter(x => x.$['android:name'] !== 'tijori.playBuild');
    app['meta-data'].push({ $: { 'android:name': 'tijori.playBuild', 'android:value': 'true' } });
    return c;
  });
};
