# 晴湾群岛配乐

两首原创器乐曲的旋律、和弦、编排和乐器合成都在 [render.py](render.py) 中。游戏可直接播放仓库内的 MP3，无需启动合成器或访问外部音乐服务。

| 场景 | 音轨 | 速度与长度 |
| --- | --- | --- |
| 首页、房间、结算 | [晴湾晨光](../../web/assets/music/lobby.mp3) | F 大调，100 BPM，24 小节，57.6 秒 |
| 对局 | [乘风环岛](../../web/assets/music/match.mp3) | D 大调，112.5 BPM，32 小节，约 68.27 秒 |

曲谱每行一小节，每格一个八分音符。`-` 表示延音，`.` 表示休止。演奏时略微错开拨弦与打击乐的起音，循环边界上的尾音及混响会叠回开头。

## 修改音乐

在仓库根目录用 Python 3 和 NumPy 运行合成器。FFmpeg 需包含 libmp3lame 编码器，可通过 `FFMPEG` 环境变量或 PATH 指定路径。找不到 FFmpeg 时脚本会尝试读取 imageio-ffmpeg 自带的版本。

```sh
python -m pip install numpy imageio-ffmpeg
python tools/music/render.py
```

脚本会重新写入 `web/assets/music/` 下的 48 kHz 立体声版本，在 `tools/music/mini/` 生成 24 kHz 单声道版本，并解码检查长度、峰值、电平和循环接缝。要同步到微信，将单声道的两个 MP3 复制到 `miniprogram/assets/`。

## 验证

`node --test tests/audio.test.mjs` 检查文件、异步切曲、音量设置和后台暂停行为。另可在安装了 Chrome 和 Playwright 的环境中执行 `node tools/music/check-browser.cjs`，通过 Web Audio 实际解码两首曲子并检查时长、音量、用户手势和页面生命周期。
