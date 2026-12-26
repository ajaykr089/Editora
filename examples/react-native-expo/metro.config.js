const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const editora = path.resolve(__dirname, '../../packages/react-native');
const config = getDefaultConfig(__dirname);
config.watchFolders = [editora];
config.resolver.extraNodeModules = { '@editora/react-native': editora };
// The package is read from this repo, whose root has another React: its imports are looked up from this app instead,
// as they are when it is installed.
config.resolver.resolveRequest = (context, name, platform) =>
  context.resolveRequest(
    context.originModulePath.startsWith(editora + path.sep) && !name.startsWith('.')
      ? { ...context, originModulePath: path.join(__dirname, 'index.js') }
      : context,
    name,
    platform,
  );
module.exports = config;
