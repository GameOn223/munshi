// Renders the app icons from public/logo.svg. Run with `npm run icons`.
import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const logo = readFileSync(new URL('../public/logo.svg', import.meta.url), 'utf8')

// Maskable icons get cropped to a circle or squircle by the launcher, so the
// artwork sits inside the central 80% and the background runs to the edges.
const bgRect = /<rect width="512" height="512" rx="116" fill="url\(#m-bg\)"\/>/
const inner = logo.replace(/^[\s\S]*?<\/defs>/, '').replace(bgRect, '').replace('</svg>', '')
const defs = logo.match(/<defs>[\s\S]*?<\/defs>/)[0]
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}<rect width="512" height="512" fill="url(#m-bg)"/><g transform="translate(51.2 51.2) scale(0.8)">${inner}</g></svg>`

const jobs = [
  { svg: logo, size: 192, out: 'icon-192.png' },
  { svg: logo, size: 512, out: 'icon-512.png' },
  { svg: maskable, size: 512, out: 'maskable-512.png' },
  { svg: maskable, size: 180, out: 'apple-touch-icon.png' },
]

for (const { svg, size, out } of jobs) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()
  writeFileSync(new URL(`../public/icons/${out}`, import.meta.url), png)
  console.log(`public/icons/${out}  ${size}px  ${png.length} bytes`)
}
