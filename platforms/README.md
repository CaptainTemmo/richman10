# 《潮汐大亨》桌面与移动应用

各端打包同一份 `web/`。Windows 自带一个仅本机能访问的游戏服务，打开程序即可和机器人对局。其他设备无法加入这个本机房间。跨设备玩时，请先在每台设备的「游戏设置 → 联机服务器」中填写同一台对外服务的地址，再建房分享房间码。

在 2.1 版的房间中，房主可在开局前选择「无限」。对局会一直进行到只剩一支队伍存活，界面会同时显示当前轮数和「无限」。需要限定时长时，仍可选择 10、20 或 30 轮。跨设备使用此模式时，联机服务器也应更新到支持无限模式的版本。

## 准备构建

使用 Node.js 22.12 或更高版本，先在仓库根目录执行以下命令。后文命令均在 `platforms/` 下执行。

```sh
cd platforms
npm ci
```

移动应用默认首次打开时显示服务器设置。也可在构建前设置环境变量 `TIDE_SERVER` 作为默认地址。使用服务器根地址，例如 `https://game.example.com`，请换成已部署的真实地址。iOS 和 Android 需要 HTTPS，Windows 也可以使用 HTTP。请勿在地址中包含口令、路径或查询参数。

```powershell
$env:TIDE_SERVER = 'https://game.example.com'
```

macOS 使用 `export TIDE_SERVER=https://game.example.com`。构建脚本将配置写入打包副本的 `tide-runtime.js`，保留原始网页。各平台生成物和缓存已在本目录的 `.gitignore` 中排除。修改前端或服务器配置后重新执行对应命令。两种移动端共用临时目录 `www/`，请依次生成。

## Windows x64

```sh
npm run windows
npm run smoke:windows
```

第一次构建需要下载 Electron 官方运行时，之后会校验并复用本地缓存。运行 `dist/v2.1/TideTycoon-win32-x64/TideTycoon.exe`，分发时保留整个文件夹。产物为未签名的便携版。新版输出目录与旧版分开。

第二条命令会用独立测试目录和临时本地端口，在隐藏的应用窗口中选角色、建房、选择无限模式并加入机器人。测试会检查对局中的轮数显示和服务端的 `maxRounds`，再验证查看手牌、用领航卡前进四格、建造滨海集市和加载两段背景音乐。第一次运行检查当前设备的 WebGL 2 支持情况并在可用时切换全景视角，第二次关闭 WebGL 验证平面棋盘回退。测试不连接外部联机服务。

若要打包分发，在 `platforms/` 运行 `tar.exe -a -cf dist/TideTycoon-2.1-win32-x64.zip -C dist/v2.1 TideTycoon-win32-x64`。收件人完整解压 ZIP 后双击其中的 `TideTycoon.exe` 即可。

本机服务只监听 `127.0.0.1:47891`，端口占用时改用临时端口。退出程序后本机房间随之关闭。多人联网可使用仓库根目录的独立服务，设置好联机地址后再创建房间。

## Android

运行 `npm run android` 生成或同步 `android/`。脚本同时更新各分辨率的启动图标和启动画面，校验原生工程中的每个网页资源。使用 Android Studio 打开该目录，或准备 JDK 21 和 Android SDK 36，在 PowerShell 中构建调试 APK。

```powershell
Set-Location android
.\gradlew.bat assembleDebug
```

macOS 或 Linux 可在 `android/` 运行 `./gradlew assembleDebug`。生成文件为 `android/app/build/outputs/apk/debug/app-debug.apk`。正式发布时，在 Android Studio 使用自己的发布密钥生成签名包。

## iOS

运行 `npm run ios` 生成或同步 `ios/App/App.xcodeproj`。在 macOS 的 Xcode 打开该项目，等待 Swift Package Manager 解析依赖后选择模拟器运行。也可以在 macOS 用 `npm run simulator` 执行模拟器编译。真机运行及归档需选择开发团队，按需替换默认标识符 `com.tideport.tycoon` 并设置签名。

移动端原生工程由锁定版本的 Capacitor 模板生成。首次运行会创建工程，再次运行会同步前端和插件、重绘图标，并按 `platforms/package.json` 中的版本号更新工程版本。需要永久保留的原生定制应加入生成脚本或单独纳入版本控制。
