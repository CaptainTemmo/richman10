import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, cp, mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { createIco, mobileArtwork } from './artwork.mjs'
import config from './capacitor.config.json' with { type: 'json' }
import { build, desktopOut, desktopStage, version } from './release.mjs'

process.chdir(import.meta.dirname)
const target = process.argv[2]
if (!['windows', 'android', 'ios'].includes(target)) throw new Error('指定 windows、android 或 ios')

function serverOrigin(input) {
  if (!input) return ''
  const url = new URL(input)
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      !(url.protocol === 'https:' || (target === 'windows' && url.protocol === 'http:'))) {
    throw new Error('TIDE_SERVER 仅支持服务器根地址，例如 https://game.example.com')
  }
  return url.origin
}

async function stageWeb(dir, server) {
  const html = await readFile('../web/index.html', 'utf8')
  if (!html.includes('</head>')) throw new Error('web/index.html 缺少 head')
  await cp('../web', dir, { recursive: true })
  const runtime = 'window.TIDE_PLATFORM = ' + JSON.stringify(target) + '\n' +
    'window.TIDE_SERVER = ' + JSON.stringify(server) + '\n'
  await writeFile(dir + '/tide-runtime.js', runtime)
  await writeFile(dir + '/index.html', html.replace('</head>', '  <script src="./tide-runtime.js"></script>\n</head>'))
}

async function desktop(dir) {
  const { packager } = await import('@electron/packager')
  const { flipFuses, FuseVersion, FuseV1Options } = await import('@electron/fuses')
  const icon = resolve(dir, 'Tide.ico')
  await createIco(icon)
  await copyFile('main.mjs', dir + '/main.mjs')
  await copyFile('smoke-client.mjs', dir + '/smoke-client.mjs')
  await cp('../server', dir + '/server', { recursive: true })
  await writeFile(dir + '/package.json', JSON.stringify({
    name: 'tide-tycoon', productName: config.appName, version, main: 'main.mjs',
  }))
  const [out] = await packager({
    dir, name: 'TideTycoon', executableName: 'TideTycoon', out: desktopOut, icon,
    buildVersion: version,
    platform: 'win32', arch: 'x64', electronVersion: '45.8.2',
    download: {
      cacheRoot: resolve('.cache'),
      // Pin the official archive digest so repeat builds can verify the cache offline.
      checksums: {
        'electron-v45.8.2-win32-x64.zip': '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3',
      },
    },
    asar: true, overwrite: true, prune: false,
    win32metadata: { ProductName: config.appName, FileDescription: config.appName },
  })
  const exe = resolve(out, 'TideTycoon.exe')
  await flipFuses(exe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  })
  console.log(exe)
}

async function mobile(platform) {
  const command = existsSync(platform) ? 'sync' : 'add'
  execFileSync(process.execPath, ['node_modules/@capacitor/cli/bin/capacitor', command, platform], {
    stdio: 'inherit',
    env: { ...process.env, CI: '1' },
  })
  // The Capacitor CLI can log copy errors and still return success.
  const assets = platform === 'android' ? 'android/app/src/main/assets/public' : 'ios/App/App/public'
  const entries = await readdir(config.webDir, { recursive: true, withFileTypes: true })
  for (const entry of entries.filter(entry => entry.isFile())) {
    const file = resolve(entry.parentPath, entry.name)
    const copy = await readFile(resolve(assets, relative(config.webDir, file)))
    if (!copy.equals(await readFile(file))) throw new Error('未同步 ' + file)
  }
  await mobileArtwork(platform)
  await stampVersion(platform)
  console.log(resolve(platform))
}

// Keep both generated projects in sync with the version used by Electron.
async function stampVersion(platform) {
  const android = platform === 'android'
  const file = android ? 'android/app/build.gradle' : 'ios/App/App.xcodeproj/project.pbxproj'
  const source = await readFile(file, 'utf8')
  const versioned = android
    ? source.replace(/versionCode \d+/, 'versionCode ' + build)
      .replace(/versionName "[\d.]+"/, 'versionName "' + version + '"')
    : source.replaceAll(/CURRENT_PROJECT_VERSION = \d+;/g, 'CURRENT_PROJECT_VERSION = ' + build + ';')
      .replaceAll(/MARKETING_VERSION = [\d.]+;/g, 'MARKETING_VERSION = ' + version + ';')
  if (!versioned.includes(version) || !versioned.includes(String(build))) {
    throw new Error('请检查工程的版本号格式 ' + file)
  }
  if (versioned !== source) await writeFile(file, versioned)
}

const server = serverOrigin(process.env.TIDE_SERVER?.trim())
const dir = resolve(target === 'windows' ? desktopStage : config.webDir)
if (![resolve('www'), resolve(desktopStage)].includes(dir)) throw new Error('暂存目录无效')
const paths = target === 'windows'
  ? ['.build', desktopStage, 'dist', desktopOut, desktopOut + '/TideTycoon-win32-x64']
  : ['www', target]
for (const path of paths) {
  if (existsSync(path) && await realpath(path) !== resolve(path)) throw new Error('构建路径不可使用符号链接 ' + path)
}
await rm(dir, { recursive: true, force: true })
await mkdir(dir, { recursive: true })
await stageWeb(target === 'windows' ? dir + '/web' : dir, server)
if (target === 'windows') await desktop(dir)
else await mobile(target)
