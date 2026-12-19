# capsa-api

Standalone Fastify SDUI v1 server for **Capsa**.

## Local
```bash
npm install
npm run dev
```

## Tests
```bash
npm test
```

## Container
```bash
podman build -t capsa-api .
podman run --rm -p 3000:3000 -e ADMIN_PUBLISH_KEY=dev-secret capsa-api
```

## Connect Capsa Flutter
```bash
flutter build apk --release --dart-define=CAPSA_API_URL=https://capsa-api.onrender.com
```
