export async function appConfigRoutes(app) {
  app.get('/api/app-config', async () => ({
    minSupportedVersion: process.env.MIN_SUPPORTED_VERSION || '0.5.0',
    latestVersion: process.env.LATEST_VERSION || '0.5.0',
    apkUrl:
      process.env.APK_DOWNLOAD_URL ||
      'https://github.com/pranjal2410719/capsa-api/releases/latest/download/app-release.apk',
    changelog:
      process.env.UPDATE_CHANGELOG ||
      'Capsa 0.5.0: new Private and Public spaces. Private lists all PDFs on your phone, with playlists and offline saves. Public has community PDFs and playlists, votes, and publishing. This is a required update.',
  }));
}
