import { ScrollViewStyleReset } from 'expo-router/html';
import type { ReactNode } from 'react';

/** The web page around the app: phone-like viewport, an icon and name for Add to Home Screen, the app's colours while it loads. */
export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1" />
        <meta name="theme-color" content="#1E3328" />
        <meta name="description" content="Every account, card and deposit in one place." />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Tijori" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.json" />
        <title>Tijori</title>
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: 'html,body{background:#1E3328;overscroll-behavior:none}' }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
