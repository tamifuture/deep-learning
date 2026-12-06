// 图像检视与对照图合成。全部用本机 Edge 渲染 HTML 后截图，不引入第三方图像库。
//   node web/tests/compose-images.mjs zoom <png> <x> <y> <w> <h> <scale> <out.png>
//   node web/tests/compose-images.mjs compare <left-dir> <right-dir> <out.png>
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const [mode, ...rest] = process.argv.slice(2)
function pngSize(buffer) {
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}
const dataUri = async file => 'data:image/png;base64,' + (await readFile(resolve(file))).toString('base64')

const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  if (mode === 'zoom') {
    const [file, x, y, w, h, scale, out] = rest
    const buffer = await readFile(resolve(file))
    const size = pngSize(buffer)
    const k = Number(scale)
    const page = await browser.newPage({ viewport: { width: Math.round(Number(w) * k), height: Math.round(Number(h) * k) }, deviceScaleFactor: 1 })
    await page.setContent(`<body style="margin:0;background:#000"><div style="width:${Math.round(Number(w) * k)}px;height:${Math.round(Number(h) * k)}px;background-image:url('${await dataUri(file)}');background-position:${-Number(x) * k}px ${-Number(y) * k}px;background-size:${size.width * k}px ${size.height * k}px;background-repeat:no-repeat"></div></body>`)
    await page.waitForTimeout(300)
    await page.screenshot({ path: resolve(out) })
    console.log('zoom', size, '->', out)
  } else if (mode === 'compare') {
    const [leftDir, rightDir, out] = rest
    const rows = [
      ['01-tunnel-entry.png', '风洞看门套'],
      ['02-main-corridor.png', '主廊斜掠地面'],
      ['03-glass-corner.png', '玻璃廊转角'],
      ['04-classroom-door.png', '研讨教室门外'],
    ]
    const first = pngSize(await readFile(resolve(leftDir, rows[0][0])))
    const cell = first.width, cellHeight = first.height
    const gap = 16, bar = 54
    const width = cell * 2 + gap * 3, height = rows.length * (cellHeight + bar) + gap * (rows.length + 1)
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    const blocks = await Promise.all(rows.map(async ([file, title], index) => {
      const left = await dataUri(resolve(leftDir, file))
      const right = await dataUri(resolve(rightDir, file))
      const top = gap + index * (cellHeight + bar + gap)
      return `<div style="position:absolute;left:${gap}px;top:${top}px;width:${cell * 2 + gap}px">
        <div style="height:${bar}px;line-height:${bar}px;font:600 26px 'Microsoft YaHei',sans-serif;color:#e9efe9">${index + 1} · ${title}
          <span style="font-weight:400;font-size:20px;color:#a9b8ae;margin-left:24px">左：R24 质感试玩　右：DF 一楼走廊试玩　${cell}×${cellHeight} 原图像素等比例</span></div>
        <div style="display:flex;gap:${gap}px">
          <img src="${left}" width="${cell}" height="${cellHeight}" style="display:block">
          <img src="${right}" width="${cell}" height="${cellHeight}" style="display:block">
        </div></div>`
    }))
    await page.setContent(`<body style="margin:0;background:#121a19;position:relative">${blocks.join('')}</body>`)
    await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth > 0))
    await page.screenshot({ path: resolve(out), fullPage: true })
    console.log('compare', width, height, '->', out)
  } else if (mode === 'compare2') {
    // 两行同机位对照：左、右目录各取两张，行标题与左右名字由命令行给出。
    const [leftDir, rightDir, out, leftName, rightName, ...specs] = rest
    const rows = specs.map(spec => spec.split('|'))
    const first = pngSize(await readFile(resolve(leftDir, rows[0][0])))
    const cell = first.width, cellHeight = first.height
    const gap = 16, bar = 60
    const width = cell * 2 + gap * 3, height = rows.length * (cellHeight + bar) + gap * (rows.length + 1)
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    const blocks = await Promise.all(rows.map(async ([file, title], index) => {
      const left = await dataUri(resolve(leftDir, file))
      const right = await dataUri(resolve(rightDir, file))
      const top = gap + index * (cellHeight + bar + gap)
      return `<div style="position:absolute;left:${gap}px;top:${top}px;width:${cell * 2 + gap}px">
        <div style="height:${bar}px;line-height:${bar}px;font:600 27px 'Microsoft YaHei',sans-serif;color:#e9efe9">${index + 1} · ${title}
          <span style="font-weight:400;font-size:20px;color:#a9b8ae;margin-left:24px">左：${leftName}　右：${rightName}　${cell}×${cellHeight} 原图像素等比例</span></div>
        <div style="display:flex;gap:${gap}px">
          <img src="${left}" width="${cell}" height="${cellHeight}" style="display:block">
          <img src="${right}" width="${cell}" height="${cellHeight}" style="display:block">
        </div></div>`
    }))
    await page.setContent(`<body style="margin:0;background:#121a19;position:relative">${blocks.join('')}</body>`)
    await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth > 0))
    await page.screenshot({ path: resolve(out), fullPage: true })
    console.log('compare2', width, height, '->', out)
  } else {
    throw new Error('未知模式 ' + mode)
  }
} finally {
  await browser.close()
}
