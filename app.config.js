const { withAndroidManifest } = require("@expo/config-plugins");

// Keeps the Android manifest free of large-screen restrictions.
//
// From Android 16, orientation and resizability restrictions are ignored on
// displays >= 600dp, and Google Play flags them as large-screen usability
// issues. So instead of `android:screenOrientation`, phones are held in portrait
// at runtime (src/hooks/use-portrait-lock.ts) while tablets and unfolded
// foldables get the full window. iOS keeps its portrait lock via the top-level
// `orientation` field, which only reaches Info.plist once the attribute below
// is stripped.
const withAndroidLargeScreenSupport = (config) =>
  withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;

    // A <supports-screens> filter would drop foldables and ChromeOS off the Play
    // listing alongside tablets. Tablet exclusion belongs in the Play Console
    // device catalog (Release > Device catalog), not here.
    delete manifest["supports-screens"];

    const application = manifest.application?.[0];
    if (application) {
      application.$["android:resizeableActivity"] = "true";

      for (const activity of application.activity ?? []) {
        delete activity.$["android:screenOrientation"];
      }
    }

    // Declare telephony optional so Google Play does not filter out non-phone
    // hardware on its behalf.
    const existing = manifest["uses-feature"] ?? [];
    if (
      !existing.some(
        (f) => f.$?.["android:name"] === "android.hardware.telephony",
      )
    ) {
      existing.push({
        $: {
          "android:name": "android.hardware.telephony",
          "android:required": "false",
        },
      });
    }
    manifest["uses-feature"] = existing;

    return mod;
  });

// Meta (Facebook) app, used by react-native-fbsdk-next for install / ad
// attribution. Public — it ships in every build.
const FACEBOOK_APP_ID = "1420812319937814";

// Normalised build environment, matching src/constants/env.ts: `production` and
// `preview*` are their own envs, anything else (including unset) is development.
const APP_ENV = (() => {
  const raw = process.env.APP_ENV ?? "";
  if (raw === "production") return "production";
  if (raw.startsWith("preview")) return "preview";
  return "development";
})();

// Emulators are a development-only affordance. Gating here as well as in
// firebaseConfig.ts keeps `USE_EMULATOR=true` left over in a .env from ever
// reaching a preview or production build's manifest.
const USE_EMULATOR = process.env.USE_EMULATOR === "true";

// Which Firebase project this build talks to. `production` uses
// delaluna-answers; development and preview use delaluna-answers-test.
//
// This selects the *native* config file (Analytics, Crashlytics, Performance,
// FCM) so it cannot drift from the JS SDK credentials below — the two halves
// resolving to different projects is invisible at runtime except for the
// PROJECT MISMATCH line in logRuntimeBanner(), and it presents as healthy
// crash reporting alongside a Firestore that denies every read.
const USES_TEST_BACKEND = APP_ENV !== "production";

module.exports = {
  expo: {
    name: "Delaluna Answers",
    slug: "delaluna-answers-mobile",
    version: "4.0.1",
    orientation: "portrait",
    icon: "./src/assets/dlla-branded/delaluna_app_icon.png",
    scheme: "delalunaanswersmobile",
    userInterfaceStyle: "automatic",
    newArchEnabled: true,
    platforms: ["ios", "android"],
    ios: {
      supportsTablet: false,
      bundleIdentifier: "com.app.delaluna.answers",
      appleTeamId: "RG6859Q9LQ",
      newArchEnabled: true,
      googleServicesFile: USES_TEST_BACKEND
        ? "./firebase/test/GoogleService-Info.plist"
        : "./GoogleService-Info.plist",
      deploymentTarget: "16.4",
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        UIBackgroundModes: ["remote-notification"],
        // Deliberately NO: iOS 27 deprecates this key. With YES, React Native's
        // StatusBar errors on every call, which is why nothing renders
        // expo-status-bar on iOS (src/components/app-status-bar.tsx).
        UIViewControllerBasedStatusBarAppearance: false,
      },
    },
    android: {
      predictiveBackGestureEnabled: false,
      // expo-media-library's plugin always adds the read-media permissions, but
      // the app only *saves* (the chat image export). Play restricts
      // READ_MEDIA_IMAGES / _VIDEO to apps whose core feature is the photo
      // library, and saving needs no permission on Android 10+.
      blockedPermissions: [
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VIDEO",
        "android.permission.READ_MEDIA_AUDIO",
        "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
        "android.permission.ACCESS_MEDIA_LOCATION",
      ],
      adaptiveIcon: {
        foregroundImage: "./src/assets/images/android-icon-foreground.png",
        backgroundImage: "./src/assets/images/android-icon-background.png",
        monochromeImage: "./src/assets/images/android-icon-monochrome.png",
      },
      package: "com.mobile.delaluna.answers",
      googleServicesFile: USES_TEST_BACKEND
        ? "./firebase/test/google-services.json"
        : "./google-services.json",
    },
    plugins: [
      withAndroidLargeScreenSupport,
      "./plugins/with-adi-registration",
      "./plugins/with-fmt-consteval-fix",
      "expo-router",
      // Before "@react-native-firebase/app", and instead of the app-check package's
      // own plugin — see the header of the file for both.
      "./plugins/with-app-check-ios",
      "@react-native-firebase/app",
      "@react-native-firebase/perf",
      "@react-native-firebase/crashlytics",
      [
        "expo-notifications",
        {
          icon: "./src/assets/dlla-branded/delaluna_app_icon.png",
          color: "#ffffff",
          sounds: [],
          enableFCMv1: true,
        },
      ],
      [
        "expo-splash-screen",
        {
          image: "./src/assets/dlla-branded/delaluna_app_icon.png",
          imageWidth: 200,
          resizeMode: "contain",
          backgroundColor: "#ffffff",
        },
      ],
      "@react-native-community/datetimepicker",
      "expo-secure-store",
      // Inline rather than from the env, so no EAS environment can drift from it
      // (see the FIREBASE_* TODO in CLAUDE.md). Both values are public by design:
      // they ship in Info.plist / strings.xml. Auto-init and event / ad-id
      // collection stay at the plugin's default (off) here and are switched on
      // at runtime by src/services/tracking.service.ts — production only, and
      // on iOS only after the user allows tracking.
      [
        "react-native-fbsdk-next",
        {
          appID: FACEBOOK_APP_ID,
          clientToken: "db583cbd165b28b2fdd35ac5f0ff72d7",
          displayName: "Delaluna Answers",
          scheme: `fb${FACEBOOK_APP_ID}`,
        },
      ],
      [
        "expo-tracking-transparency",
        {
          // Shown in Apple's App Tracking Transparency prompt; App Review reads it.
          userTrackingPermission:
            "Delaluna Answers uses this to measure which ads bring people to the app. Your birth data and chats are never shared.",
        },
      ],
      [
        "expo-media-library",
        {
          // Add-only: the chat image export saves to Photos and never reads it.
          photosPermission: false,
          savePhotosPermission:
            "Allow Delaluna Answers to save chat images to your Photos.",
          granularPermissions: ["photo"],
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            // Google Play has required API 36 for new uploads since 2026-08-31;
            // API 35 no longer accepts an update at all. 36 is also what Expo
            // SDK 57 / React Native 0.86 default to, so this block only pins
            // what it needs to and does not hold the project a level behind.
            //
            // The Android 16 behaviour changes that apply at this target are
            // already handled: edge-to-edge is enforced with no opt-out (the
            // `android.edgeToEdgeEnabled` flag is gone as of SDK 57 — setting
            // it is now a prebuild error); orientation and resizability
            // restrictions are ignored at >= 600dp, which is exactly what
            // withAndroidLargeScreenSupport and src/hooks/use-portrait-lock.ts
            // were written for; and predictive back stays off via
            // `android.predictiveBackGestureEnabled`, whose
            // `android:enableOnBackInvokedCallback="false"` is still honoured
            // at API 36 (it stops being honoured at API 37).
            //
            // AGP matches the version React Native itself builds with
            // (`agp` in node_modules/react-native/gradle/libs.versions.toml).
            // Re-check it on every React Native upgrade.
            compileSdkVersion: 36,
            targetSdkVersion: 36,
            AGPVersion: "8.12.0",
          },
          ios: {
            deploymentTarget: "16.4",
            useFrameworks: "static",
            buildReactNativeFromSource: true,
            // The iOS 27 SDK (Xcode 27) refuses to launch an app that hasn't
            // adopted the UIScene life cycle. This moves React Native startup
            // into Expo's `ExpoAppSceneDelegate` and adds the scene manifest.
            // Needs expo >= 57.0.23; SDK 58's template does it natively, so
            // delete this line on that upgrade.
            enableSceneSupport: true,
          },
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
    extra: {
      router: {},
      eas: {
        projectId: "a267fc5e-e587-4e94-b9ab-1cddd6decb94",
      },
      FIREBASE_API_KEY: process.env.FIREBASE_API_KEY,
      FIREBASE_AUTH_DOMAIN: process.env.FIREBASE_AUTH_DOMAIN,
      FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
      FIREBASE_STORAGE_BUCKET: process.env.FIREBASE_STORAGE_BUCKET,
      FIREBASE_MESSAGING_SENDER_ID: process.env.FIREBASE_MESSAGING_SENDER_ID,
      FIREBASE_APP_ID: process.env.FIREBASE_APP_ID,
      APP_ENV: process.env.APP_ENV,
      USE_EMULATOR,
      EMULATOR_HOST_ANDROID: process.env.EMULATOR_HOST_ANDROID,
      EMULATOR_HOST_IOS: process.env.EMULATOR_HOST_IOS,
      REVENUECAT_AAS_API_KEY: process.env.REVENUECAT_AAS_API_KEY,
      REVENUECAT_GPS_API_KEY: process.env.REVENUECAT_GPS_API_KEY,
      // Test Store purchases are free, and everything in `extra` is readable from
      // an installed build, so a production build must not carry this key.
      REVENUECAT_TST_API_KEY: USES_TEST_BACKEND
        ? process.env.REVENUECAT_TST_API_KEY
        : undefined,
      // App Check debug token for dev builds (src/services/app-check.service.ts).
      // A registered debug token passes App Check from any device, so a
      // production build must never carry one.
      APP_CHECK_DEBUG_TOKEN: USES_TEST_BACKEND
        ? process.env.APP_CHECK_DEBUG_TOKEN
        : undefined,
      // No RevenueCat secret (sk_) keys here. Everything under `extra` is
      // serialized into the app manifest and readable from any installed build
      // via `Constants.expoConfig.extra`, so an sk_ key placed here is public.
      // Secret-key calls live in Cloud Functions, which read REVENUECAT_KEY_V2
      // from Firebase Secret Manager (functions/src/index.ts).
    },
    // Bumped with `version`: 4.0 adds a native module (expo-media-library, for
    // saving chat images to Photos), so an OTA update built for it must never
    // reach a 3.0 binary — it would crash on import there.
    runtimeVersion: "4.0.0",
    updates: {
      url: "https://u.expo.dev/a267fc5e-e587-4e94-b9ab-1cddd6decb94",
    },
  },
};
