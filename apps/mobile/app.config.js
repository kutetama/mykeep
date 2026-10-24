const IS_DEV = process.env.APP_VARIANT === "development";

export default {
  expo: {
    ...(IS_DEV
      ? {
          name: "mykeep (개발)",
          scheme: "mykeep-dev",
        }
      : {
          name: "mykeep",
          scheme: "mykeep",
        }),
    slug: "mykeep",
    version: "0.5.13",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    assetBundlePatterns: ["**/*"],
    experiments: {
      reactCompiler: true,
    },
    ios: {
      supportsTablet: true,
      icon: {
        light: "./assets/icon.png",
        tinted: "./assets/icon-tinted.png",
      },
      bundleIdentifier: IS_DEV
        ? "app.kutetama.mykeep.dev"
        : "app.kutetama.mykeep",
      splash: {
        image: "./assets/splash.png",
        resizeMode: "contain",
        backgroundColor: "#F7F8F4",
        dark: {
          image: "./assets/splash-white.png",
          resizeMode: "contain",
          backgroundColor: "#172D2A",
        },
      },
      config: {
        usesNonExemptEncryption: false,
      },
      infoPlist: {
        NSAppTransportSecurity: {
          NSAllowsArbitraryLoads: true,
        },
      },
      buildNumber: "1",
    },
    android: {
      blockedPermissions: ["android.permission.RECORD_AUDIO"],
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#F7F8F4",
        monochromeImage: "./assets/adaptive-icon.png",
      },
      splash: {
        image: "./assets/splash.png",
        resizeMode: "contain",
        backgroundColor: "#ffffff",
        dark: {
          image: "./assets/splash-white.png",
          resizeMode: "contain",
          backgroundColor: "#172D2A",
        },
      },
      package: IS_DEV ? "app.kutetama.mykeep.dev" : "app.kutetama.mykeep",
      versionCode: 26,
    },
    plugins: [
      "./plugins/short-native-paths.js",
      "./plugins/trust-local-certs.js",
      "./plugins/camera-not-required.js",
      "expo-router",
      [
        "expo-share-intent",
        {
          iosActivationRules: {
            NSExtensionActivationSupportsWebURLWithMaxCount: 1,
            NSExtensionActivationSupportsWebPageWithMaxCount: 1,
            NSExtensionActivationSupportsImageWithMaxCount: 1,
            NSExtensionActivationSupportsMovieWithMaxCount: 0,
            NSExtensionActivationSupportsText: true,
            NSExtensionActivationSupportsFileWithMaxCount: 10,
            NSExtensionActivationRule:
              'SUBQUERY (extensionItems, $extensionItem, SUBQUERY ($extensionItem.attachments, $attachment, SUBQUERY ($attachment.registeredTypeIdentifiers, $uti, $uti UTI-CONFORMS-TO "com.adobe.pdf" || $uti UTI-CONFORMS-TO "public.image" || $uti UTI-CONFORMS-TO "public.url" || $uti UTI-CONFORMS-TO "public.plain-text").@count >= 1).@count >= 1).@count >= 1',
          },
          androidIntentFilters: ["text/plain"],
        },
      ],
      "expo-secure-store",
      [
        "expo-image-picker",
        {
          photosPermission:
            "The app access your photo gallary on your request to hoard them.",
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            usesCleartextTraffic: true,
            targetSdkVersion: 36,
            ndkVersion: "27.1.12297006",
            // Extract libraries at install time so ARM translation can load
            // the app's ABI instead of the emulator host ABI from the APK.
            useLegacyPackaging: true,
          },
          ios: {
            // Apps built with the iOS 27 SDK (Xcode 27) must use the UIScene
            // lifecycle. Can be removed on SDK 58+, where it's the default.
            enableSceneSupport: true,
          },
        },
      ],
      "expo-sharing",
      "expo-web-browser",
    ],
    extra: {
      router: {
        origin: false,
      },
    },
  },
};
