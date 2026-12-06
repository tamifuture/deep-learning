// 图像像素差统计（Chromium canvas 实现，不依赖本地图像库）。
//   node png-diff.mjs <dirA> <dirB>
// 输出每张同名 PNG 的平均/99 分位/最大通道差与超 8 像素占比。
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const [dirA, dirB] = process.argv.slice(2)
const names = (await readdir(dirA)).filter(name => name.toLowerCase().endsWith('.png')).sort()
const browser = await chromium.launch({ channel: 'msedge', args: ['--headless=new'] })
const page = await browser.newPage()
await page.goto('about:blank')

for (const name of names) {
  const a = 'data:image/png;base64,' + (await readFile(join(dirA, name))).toString('base64')
  const b = 'data:image/png;base64,' + (await readFile(join(dirB, name))).toString('base64')
  const row = await page.evaluate(async ([a, b]) => {
    const load = src => new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = reject
      image.src = src
    })
    const [ia, ib] = await Promise.all([load(a), load(b)])
    if (ia.width !== ib.width || ia.height !== ib.height) return { error: `${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` }
    const read = image => {
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(image, 0, 0)
      return ctx.getImageData(0, 0, image.width, image.height).data
    }
    const da = read(ia)
    const db = read(ib)
    const histogram = new Array(256).fill(0)
    let sum = 0, max = 0, over = 0
    const n = da.length / 4
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]))
      histogram[d]++
      sum += d
      if (d > max) max = d
      if (d > 8) over++
    }
    let acc = 0, p99 = 0
    for (let d = 0; d < 256; d++) { acc += histogram[d]; if (acc >= n * 0.99) { p99 = d; break } }
    return { mean: +(sum / n).toFixed(3), p99, max, over8: +(over / n * 100).toFixed(3), width: ia.width, height: ia.height }
  }, [a, b])
  console.log(name, JSON.stringify(row))
}
await browser.close()
