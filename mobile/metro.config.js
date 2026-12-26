const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// pnpm usa enlaces simbólicos para las dependencias del workspace. Metro debe
// resolverlos para que Expo Router pueda calcular los hashes de los módulos.
config.resolver.unstable_enableSymlinks = true;
config.watchFolders = [path.resolve(__dirname, '..')];
config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, 'node_modules'),
  path.resolve(__dirname, '../node_modules'),
];

module.exports = config;
