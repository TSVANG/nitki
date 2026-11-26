const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'assets'), {recursive:true});
const bridge = path.dirname(require.resolve('@vkontakte/vk-bridge/package.json'));
fs.copyFileSync(path.join(bridge, 'dist/browser.min.js'),path.join(root,'assets/vk-bridge.min.js'));
fs.copyFileSync(path.join(bridge, 'LICENSE'),path.join(root,'assets/vk-bridge.LICENSE'));
execFileSync(process.execPath,[require.resolve('tailwindcss/lib/cli.js'),'-c','tailwind.config.cjs','-i','scripts/ui.css','-o','assets/ui.css','--minify'],{cwd:root,stdio:'inherit'});
