لول کباب محمد اصفهانی — Manager Android app
=========================

Open the `android` folder in Android Studio, sync Gradle, then Run on a device/emulator.

In the app:
1. Set base URL to your Node server (example: http://192.168.1.10:3000)
2. Set the same MANAGER_API_KEY you configured on the server
3. Tap Start listening

Server env (see .env.example):
- MANAGER_API_KEY=...
- optional MANAGER_INGEST_URL when website orders hit Vercel but inbox lives on Node
