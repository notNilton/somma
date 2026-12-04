// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

const { transformer, resolver } = config;

config.transformer = {
  ...transformer,
  babelTransformerPath: require.resolve('react-native-svg-transformer'),
};
const defaultResolveRequest = config.resolver.resolveRequest;

config.resolver = {
  ...resolver,
  assetExts: resolver.assetExts.filter((ext) => ext !== 'svg'),
  sourceExts: [...resolver.sourceExts, 'svg'],
  extraNodeModules: {
    ...resolver.extraNodeModules,
    '@react-native-firebase/analytics': path.resolve(__dirname, 'services/mockFirebaseAnalytics.ts'),
  },
  resolveRequest: (context, moduleName, platform) => {
    if (
      platform === 'web' &&
      (moduleName.includes('ExpoSecureStore') ||
        (context.originModulePath &&
          context.originModulePath.includes('expo-secure-store') &&
          moduleName.includes('ExpoSecureStore')))
    ) {
      return {
        filePath: path.resolve(__dirname, 'services/ExpoSecureStore.web.ts'),
        type: 'sourceFile',
      };
    }
    if (defaultResolveRequest) {
      return defaultResolveRequest(context, moduleName, platform);
    }
    return context.resolveRequest(context, moduleName, platform);
  },
};

module.exports = config;
