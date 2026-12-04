# Somma — Mobile App

Flutter app (Android and iOS) for the Somma Go API (`backend/`, `/api/v1` routes). Requires no backend changes: login returns a JWT in the response body, which the app stores and sends via `Authorization: Bearer` (the web client uses the `somma_session` cookie).

Replaces the legacy Expo app in `app/`.

## Screens

- Login and sign-up, with configurable server URL (under "Server")
- Monthly transactions: shows only days with entries, running balance, and daily totals; swipe or use arrows to switch months, tap the month (or the tab again) to jump back to today; filter by income and expenses
- Tap an entry to edit, long-press to delete; for recurring entries, edits and deletions apply to this and future occurrences
- New entry: Income, Debit, Credit, Savings, and Budget; credit entries select the card account and support installments; "Repeat monthly" with optional end date
- Pay card bill: select card, paying account, amount (defaults to used balance), and date
- Accounts: net worth, breakdown by type, accounts grouped with their cards; create/edit bank, holder, tax ID, and card (limit, closing day, due day); adjust balance; delete
- Current month projections: average spend, projected end-of-month balance, runway, cards, and purchase simulator
- System-adaptive light and dark themes

Account-to-account transfers are not yet implemented in the backend (`POST /api/v1/transfers`); once available, they will be added as a third tab in `pages/entry.dart`.

## Running

With the backend running (`make up` at the repo root, port 3300):

```bash
cd mobile
flutter pub get
flutter run                                                  # Android emulator: uses http://10.0.2.2:3300
flutter run --dart-define=API_URL=http://192.168.0.10:3300   # physical device: host LAN IP
flutter run --dart-define=API_URL=https://api.example.com    # production
```

On the iOS simulator, the default is `http://localhost:3300`. The server URL can also be changed on the login screen.

### Release (Android)

```bash
flutter build apk --release --split-per-abi --obfuscate --split-debug-info=build/symbols \
  --dart-define=API_URL=https://api.example.com
~/Android/Sdk/platform-tools/adb install -r build/app/outputs/flutter-apk/app-arm64-v8a-release.apk
```

For Google Play, replace `apk --split-per-abi` with `appbundle`. For iOS: `flutter build ipa` (requires macOS).

Release signing relies on `android/key.properties` + `android/app/upload-keystore.jks`, which are excluded from git. **Back up both files securely**: without them, you cannot update an already-installed app or publish store updates. Without `key.properties`, release builds fall back to the debug key.

The app icon (white S + green square on black) is located in `android/app/src/main/res/mipmap-*` (adaptive, with monochrome version for themed icons), `AppIcon.appiconset` for iOS, and `web/icons`.

### HTTP without TLS

The local development server speaks plain HTTP, so cleartext traffic is enabled in the app: `android:usesCleartextTraffic` in `AndroidManifest.xml` and `NSAllowsArbitraryLoads` in `Info.plist`. In production, serve the API over HTTPS and remove both exceptions.

## Code Structure

| File | Purpose |
|---|---|
| `lib/api.dart` | HTTP client, token handling, API routes |
| `lib/models.dart` | API JSON models (amounts in cents) |
| `lib/session.dart` | Authenticated user state |
| `lib/store.dart` | Shared accounts, cards, and categories; `changed()` refreshes screens after writes |
| `lib/ui.dart` | Currency, dates, colors, banks/tax IDs, common inputs and widgets |
| `lib/pages/` | App screens |

Design language matches the web app: flat, neutral, no rounded corners, shadows, or gradients; color is reserved for values (income/expense) and entry types. Theme configuration is in `lib/main.dart`.
