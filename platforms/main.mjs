import { app, BrowserWindow, dialog, Menu, session } from 'electron'
import { once } from 'node:events'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { createServer } from './server/index.mjs'
import { testClient } from './smoke-client.mjs'

const smokeTest = process.argv.includes('--smoke-test')

// Keeping the same origin across launches preserves the user's remote server setting.
async function startLocalServer(server) {
  const listen = async port => {
    server.listen(port, '127.0.0.1')
    await once(server, 'listening')
    return 'http://127.0.0.1:' + server.address().port
  }
  if (smokeTest) return listen(0)
  try {
    return await listen(47891)
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error
    return listen(0)
  }
}

async function openGame() {
  const server = createServer({ webRoot: join(app.getAppPath(), 'web') })
  app.on('before-quit', () => {
    server.close()
    server.closeAllConnections()
  })
  const origin = await startLocalServer(server)
  Menu.setApplicationMenu(null)
  if (smokeTest) {
    // A preconfigured server must never receive smoke-test traffic.
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (req, done) => done({ cancel: new URL(req.url).origin !== origin }),
    )
  }
  session.defaultSession.setPermissionRequestHandler((_web, permission, callback) => {
    callback(permission === 'clipboard-sanitized-write')
  })
  const win = new BrowserWindow({
    title: app.getName(),
    width: 1392,
    height: 900,
    minWidth: 720,
    minHeight: 540,
    show: false,
    backgroundColor: '#dff8f6',
    icon: join(app.getAppPath(), 'web', 'icon.png'),
    webPreferences: {
      sandbox: true, nodeIntegration: false, contextIsolation: true,
      backgroundThrottling: !smokeTest,
      webgl: !(smokeTest && process.argv.includes('--smoke-no-webgl')),
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault()
  })
  app.on('second-instance', () => {
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  await win.loadURL(origin + '/')
  if (smokeTest) {
    const run = script => win.webContents.executeJavaScript(script)
    if (await run('!!window.TIDE_SERVER')) {
      await run("localStorage.setItem('tide.server', JSON.stringify(location.origin))")
      await win.loadURL(origin + '/')
    }
    const result = await run('(' + testClient.toString() + ')()')
    await writeFile(join(app.getPath('userData'), 'smoke-result.json'), JSON.stringify(result))
    app.exit(0)
    return
  }
  win.show()
}

if (app.requestSingleInstanceLock()) {
  app.setAppUserModelId('com.tideport.tycoon')
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(openGame).catch(error => {
    console.error(error)
    if (smokeTest) {
      writeFile(join(app.getPath('userData'), 'smoke-result.json'), JSON.stringify({ error: String(error) }))
        .finally(() => app.exit(1))
      return
    } else {
      dialog.showErrorBox('潮汐大亨启动失败', error.message)
    }
    app.exit(1)
  })
} else {
  app.exit(process.argv.includes('--smoke-test') ? 1 : 0)
}
