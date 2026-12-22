import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const icon = '../web/icon.png'
const background = '#47b9ff'

// Preserve the dimensions supplied by the native template for each density.
export async function mobileArtwork(platform) {
  const root = platform === 'android' ? 'android/app/src/main/res' : 'ios/App/App/Assets.xcassets'
  const images = (await readdir(root, { recursive: true })).filter(path =>
    /^(ic_launcher(_foreground|_round)?|AppIcon-512@2x|splash(-2732x2732(-[12])?)?)\.png$/i.test(path.split(/[\\/]/).pop())
  )
  if (!images.length) throw new Error('找不到原生应用图标模板')
  for (const relative of images) {
    const path = join(root, relative)
    const { width, height } = await sharp(path).metadata()
    const scale = /splash/i.test(relative) ? 0.32 : relative.includes('foreground') ? 0.65 : 1
    const side = Math.round(Math.min(width, height) * scale)
    const logo = await sharp(icon).resize(side).png().toBuffer()
    await sharp({ create: { width, height, channels: 3, background } })
      .composite([{ input: logo, gravity: 'centre' }])
      .removeAlpha().png().toFile(path)
  }
}

export async function createIco(path) {
  // An ICO directory with PNG frames keeps both taskbar and Explorer icons sharp.
  const sizes = [16, 32, 48, 64, 128, 256]
  const header = Buffer.alloc(6 + sizes.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  const frames = [header]
  let offset = header.length
  for (const [index, size] of sizes.entries()) {
    const png = await sharp(icon).resize(size).ensureAlpha().png().toBuffer()
    const entry = 6 + index * 16
    header[entry] = header[entry + 1] = size % 256
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(png.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    frames.push(png)
    offset += png.length
  }
  await writeFile(path, Buffer.concat(frames))
}
