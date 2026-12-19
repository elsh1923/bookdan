// Wraps app.json. It adds the Firebase file (needed for push messages) only when it exists, so the app still builds
// without it. Locally, put google-services.json next to this file. On EAS, store it as a file environment variable named
// GOOGLE_SERVICES_JSON. See docs/push-notifications.md.
const fs = require('fs');

// Continue with Google on a phone comes back to the app through the reversed client id (src/google.ts), so a build must register that as a
// link scheme. It is added only when the Android or iOS client id is set for the build; otherwise the scheme stays as in app.json.
const reversed = (id) => (id && /\.apps\.googleusercontent\.com$/.test(id) ? id.split('.').reverse().join('.') : null);

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const hasFile = fs.existsSync(file);
  const schemes = [config.scheme, reversed(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID), reversed(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID)].filter(Boolean);
  return {
    ...config,
    scheme: schemes.length > 1 ? schemes : config.scheme,
    android: { ...config.android, ...(hasFile ? { googleServicesFile: file } : {}) },
  };
};
