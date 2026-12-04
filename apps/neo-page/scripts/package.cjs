'use strict';
// Windows: dist/NeoPage-Setup-<v>.exe (auto-updating) + portable zip. On a Mac (GitHub Actions): Apple Silicon + Intel dmgs.
const path = require('node:path');
const builder = require('electron-builder');
builder.build({
  projectDir: path.join(__dirname, '..'),
  ...(process.platform === 'darwin' ? { mac: ['dmg:arm64', 'dmg:x64', 'zip:arm64', 'zip:x64'] } : { win: ['nsis:x64', 'zip:x64'] }),
  publish: 'never',
  config: {
    appId: 'com.cyberstudios.neopage', productName: 'Neo-Page', executableName: 'NeoPage', copyright: 'CyberStudios',
    directories: { output: 'dist' }, asar: true, npmRebuild: false,
    files: ['src/**', 'package.json', '!tests/**', '!scripts/**', '!build/**'],
    win: { icon: 'build/icon.ico', requestedExecutionLevel: 'asInvoker', artifactName: 'NeoPage-${version}-Windows-${arch}.${ext}' },
    nsis: { oneClick: true, perMachine: false, allowElevation: false, artifactName: 'NeoPage-Setup-${version}.${ext}', shortcutName: 'Neo-Page', uninstallDisplayName: 'Neo-Page' },
    mac: { icon: 'build/icon.png', category: 'public.app-category.graphics-design', artifactName: 'NeoPage-${version}-mac-${arch}.${ext}', identity: null, hardenedRuntime: false },
    dmg: { title: "Neo-Page ${version}" },
    publish: [{ provider: 'generic', url: 'https://cyberthreed.github.io/CyberStudios/updates/neo-page/' }],
  },
}).then(files => console.log('Built:\n' + files.join('\n'))).catch(error => { console.error(error); process.exitCode = 1; });
