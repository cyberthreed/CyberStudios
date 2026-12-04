'use strict';
// Builds the Windows installer (auto-updating) and a portable ZIP.
//   dist/Byte-Setup-<version>.exe   install once; later versions update themselves
//   dist/Byte-<version>-Windows-x64.zip   portable copy (no auto-update)
//   dist/latest.yml   update feed entry, published to site/updates/byte/ by the release step
// On a Mac (GitHub Actions macos-latest) it builds the universal Mac app instead:
//   dist/Byte-<version>-mac-universal.dmg and .zip
const path = require('node:path');
const builder = require('electron-builder');
require('./make-icon.cjs').generateIcon();
const root = path.join(__dirname, '..');
builder.build({
  projectDir: root,
  ...(process.platform === 'darwin' ? { mac: ['dmg:universal', 'zip:universal'] } : { win: ['nsis:x64', 'zip:x64'] }),
  publish: 'never',
  config: {
    appId: 'com.cyberstudios.byte',
    productName: 'Byte Resident',
    executableName: 'Byte',
    copyright: 'CyberStudios',
    directories: { output: 'dist' },
    asar: true,
    npmRebuild: false,
    files: ['src/**', 'package.json', '!build/**', '!tests/**', '!scripts/**', '!docs/**', '!test-results/**'],
    win: {
      icon: 'src/assets/icon.ico',
      signAndEditExecutable: true,
      requestedExecutionLevel: 'asInvoker',
      artifactName: 'Byte-${version}-Windows-${arch}.${ext}',
    },
    mac: {
      icon: 'build/icon-mac.png', category: 'public.app-category.entertainment',
      artifactName: 'Byte-${version}-mac-${arch}.${ext}', identity: null, hardenedRuntime: false,
    },
    dmg: { title: 'Byte ${version}' },
    nsis: {
      oneClick: true, perMachine: false, allowElevation: false,
      artifactName: 'Byte-Setup-${version}.${ext}',
      shortcutName: 'Byte', uninstallDisplayName: 'Byte Resident',
      deleteAppDataOnUninstall: false,
    },
    publish: [{ provider: 'generic', url: 'https://cyberthreed.github.io/CyberStudios/updates/byte/' }],
  },
}).then(files => console.log('Built:\n' + files.join('\n'))).catch(error => { console.error(error); process.exitCode = 1; });
