const fs = require('fs');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Only for work on the packages themselves: after `npm run link`, they come from this repository instead of npm.
// An app of your own needs nothing of this.
const packages = path.resolve(__dirname, '../../packages');
const linked = fs.lstatSync(path.join(__dirname, 'node_modules/@editora/react-native')).isSymbolicLink();
if (linked) {
  config.watchFolders = [packages];
  // While you develop, `import()` fetches its part from the folder of the app, where these packages are not. So all of it
  // comes at once.
  const rewrite = config.server.rewriteRequestUrl ?? ((url) => url);
  config.server.rewriteRequestUrl = (url) => rewrite(url.replace(/([?&])lazy=true/, '$1lazy=false'));
  // What the packages import is looked up from this app, as it is when they are installed: the repository has another React.
  config.resolver.resolveRequest = (context, name, platform) =>
    context.resolveRequest(
      context.originModulePath.startsWith(packages + path.sep) && !name.startsWith('.')
        ? { ...context, originModulePath: path.join(__dirname, 'package.json') }
        : context,
      name,
      platform,
    );
}

module.exports = config;
