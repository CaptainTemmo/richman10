import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { desktopOut, release } from './release.mjs'

process.chdir(import.meta.dirname)
const exe = resolve(desktopOut, 'TideTycoon-win32-x64/TideTycoon.exe')
for (const fallback of [false, true]) {
  const profile = mkdtempSync(resolve('.build/smoke-' + release + '-'))
  const report = resolve(profile, 'smoke-result.json')
  const flags = fallback ? ['--smoke-no-webgl'] : []
  try {
    execFileSync(exe, ['--smoke-test', '--user-data-dir=' + profile, ...flags], {
      windowsHide: true, timeout: 90000, stdio: 'inherit',
    })
  } catch (error) {
    try { console.error(readFileSync(report, 'utf8')) } catch { /* app failed before reporting */ }
    throw error
  }
  const result = JSON.parse(readFileSync(report, 'utf8'))
  if (fallback && result.webgl) throw Error('未触发平面棋盘回退')
  console.log('已验证选角、无限模式、手牌、掷骰与大地产建造', result)
}
