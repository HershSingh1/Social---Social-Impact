// Expo merges app.json into config before evaluating this file.
module.exports = ({ config }) => {
  const projectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId;
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  // Development and TestFlight (preview) builds need the project id and the two Supabase values.
  if (/^(development|preview)/.test(process.env.EAS_BUILD_PROFILE ?? '')) {
    const required = {
      EAS_PROJECT_ID: projectId,
      EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    };
    for (const [name, value] of Object.entries(required)) {
      if (!value || /YOUR[-_]/i.test(value)) throw new Error(`Configure ${name} before building`);
    }
  }
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      'expo-dev-client',
      ['expo-image-picker', {
        photosPermission: 'Allow Figo to choose a profile photo.',
        cameraPermission: 'Allow Figo to take a group or profile photo.',
        microphonePermission: false,
      }],
      ['react-native-maps', mapsKey ? { androidGoogleMapsApiKey: mapsKey } : {}], // key is backlogged (TEC-103); Android map is blank without it
    ],
    extra: { ...config.extra, ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}) },
  };
};
