const { app, BrowserWindow, Menu, session, shell } = require("electron")
const path = require("node:path")

const APP_URL = "https://v0-notjustanoffice.vercel.app"
const APP_ORIGIN = new URL(APP_URL).origin
const APP_USER_MODEL_ID = "com.notjustanoffice.desktop"
const ALLOWED_PERMISSIONS = new Set(["clipboard-read", "clipboard-sanitized-write", "notifications"])

const offlinePage = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>notjustanoffice</title>
    <style>
      html, body { height: 100%; margin: 0; }
      body {
        display: flex; align-items: center; justify-content: center;
        background: #0e0e10; color: #f5f5f7;
        font-family: "Segoe UI", system-ui, sans-serif; text-align: center;
      }
      main { max-width: 420px; padding: 32px; }
      h1 { margin: 0 0 10px; font-size: 22px; font-weight: 600; }
      p { margin: 0 0 24px; color: #9a9aa2; font-size: 14px; line-height: 1.6; }
      button {
        border: 0; border-radius: 10px; padding: 11px 20px; cursor: pointer;
        background: #5fc6e0; color: #08191f; font: inherit; font-weight: 600;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>You're offline</h1>
      <p>notjustanoffice needs an internet connection. Check the Wi-Fi and try again.</p>
      <button type="button" onclick="location.href='${APP_URL}'">Try again</button>
    </main>
  </body>
</html>`)}`

function isAppUrl(rawUrl) {
  try {
    return new URL(rawUrl).origin === APP_ORIGIN
  } catch {
    return false
  }
}

function configureMenu() {
  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(null)
    return
  }
  // macOS needs an application menu for standard shortcuts such as Cmd+C, Cmd+V, Cmd+Q and window management.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
      { role: "editMenu" },
      { role: "viewMenu" },
      { role: "windowMenu" },
    ]),
  )
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 875,
    minWidth: 900,
    minHeight: 600,
    title: "notjustanoffice",
    backgroundColor: "#0e0e10",
    ...(process.platform === "darwin" ? {} : { icon: path.join(__dirname, "assets", "icon.ico") }),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  win.once("ready-to-show", () => win.show())

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url)) return { action: "allow" }
    if (url.startsWith("https://") || url.startsWith("http://") || url.startsWith("mailto:")) {
      shell.openExternal(url)
    }
    return { action: "deny" }
  })

  win.webContents.on("will-navigate", (event, url) => {
    if (isAppUrl(url)) return
    event.preventDefault()
    if (url.startsWith("https://") || url.startsWith("http://") || url.startsWith("mailto:")) {
      shell.openExternal(url)
    }
  })

  win.webContents.on("did-fail-load", (_event, errorCode, _description, _url, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return
    win.loadURL(offlinePage)
  })

  win.loadURL(APP_URL)
  return win
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on("second-instance", () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId(APP_USER_MODEL_ID)
    configureMenu()

    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
      const origin = details?.requestingUrl ? new URL(details.requestingUrl).origin : ""
      callback(origin === APP_ORIGIN && ALLOWED_PERMISSIONS.has(permission))
    })

    // Chromium checks this handler before showing system notifications; keep it aligned with requests.
    session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
      return permission === "notifications" && requestingOrigin === APP_ORIGIN
    })

    createWindow()

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
  })
}
