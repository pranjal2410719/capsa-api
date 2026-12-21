export async function appConfigRoutes(app) {
  app.get('/api/app-config', async () => ({
    minSupportedVersion: process.env.MIN_SUPPORTED_VERSION || '0.5.1',
    latestVersion: process.env.LATEST_VERSION || '0.5.1',
    apkUrl:
      process.env.APK_DOWNLOAD_URL ||
      'https://github.com/pranjal2410719/capsa-api/releases/latest/download/app-release.apk',
    changelog:
      process.env.UPDATE_CHANGELOG ||
      'Capsa 0.5.1: added Browse PDFs system file picker to PublishScreen so you can pick and publish any PDF without needing All Files Access.',
  }));
}
