/** `RTL=1 npm start` shows the app from right to left. Expo Go goes by this file alone, so it cannot be a setting in the app. */
module.exports = ({ config }) => (process.env.RTL ? { ...config, extra: { ...config.extra, forcesRTL: true } } : config);
