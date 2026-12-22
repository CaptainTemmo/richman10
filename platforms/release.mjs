import pkg from './package.json' with { type: 'json' }

// Keep the desktop staging, output and smoke-test paths on the same release.
export const version = pkg.version
if (!/^[1-9]\d*\.\d{1,2}\.\d{1,2}$/.test(version)) throw new Error('请检查应用版本号 ' + version)
const [major, minor, patch] = version.split('.').map(Number)
export const build = major * 10000 + minor * 100 + patch
export const release = 'v' + major + '.' + minor
export const desktopOut = 'dist/' + release
export const desktopStage = '.build/' + release
