// Targeted minimal guard for Baseline >= 2022 browsers (Chrome 93+, Safari/iOS 15.4+, Firefox 92+).
// Avoids bundling redundant ES2019-ES2022 polyfills while safely supporting Safari < 17 URL.canParse.
if (typeof URL !== 'undefined' && !('canParse' in URL)) {
  (URL as any).canParse = function (url: string, base?: string) {
    try {
      new URL(url, base);
      return true;
    } catch {
      return false;
    }
  };
}
