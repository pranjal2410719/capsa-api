export async function appConfigRoutes(app) {
  app.get('/api/app-config', async () => ({
    minSupportedVersion: process.env.MIN_SUPPORTED_VERSION || '0.1.0',
    latestVersion: process.env.LATEST_VERSION || '0.3.0',
    apkUrl:
      process.env.APK_DOWNLOAD_URL ||
      'https://github.com/pranjal2410719/capsa-api/releases/latest/download/app-release.apk',
    changelog:
      process.env.UPDATE_CHANGELOG ||
      'Courses page redesign with a new library banner, animated subject chips and course cards.',
  }));
}
