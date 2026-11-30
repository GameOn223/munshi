import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import type { DayPoint } from '../shared/ledger'
import { fmt, rs, ui } from '../lib/i18n'

const W = 340
const PAD = { top: 30, right: 6, bottom: 30, left: 6 }
const BAR_MAX = 24
const R = 4

/** Column with a 4px rounded top and a square foot on the baseline. */
function columnPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return ''
  const r = Math.min(R, h, w / 2)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

function shortLabel(n: number) {
  if (n >= 100000) return `${fmt(Math.round(n / 1000) / 100)}L`
  if (n >= 1000) return `${fmt(Math.round(n / 100) / 10)}k`
  return fmt(n)
}

/**
 * Sales per day as columns. One series, so no legend: the card title names it.
 * Value labels only on today and the best day; tap any column for its value.
 */
export function SalesChart({ points, lang, height = 190 }: { points: DayPoint[]; lang: Lang; height?: number }) {
  const t = ui[lang]
  const [active, setActive] = useState<number | null>(null)
  const n = points.length
  const plotW = W - PAD.left - PAD.right
  const plotH = height - PAD.top - PAD.bottom
  const band = plotW / n
  const barW = Math.min(BAR_MAX, band * 0.6)
  const max = Math.max(1, ...points.map((p) => p.sales))
  const best = points.reduce((b, p, i) => (p.sales > points[b].sales ? i : b), 0)
  const day = new Intl.DateTimeFormat(`${lang}-IN`, { weekday: 'short' })
  const full = new Intl.DateTimeFormat(`${lang}-IN`, { weekday: 'long', day: 'numeric', month: 'short' })
  const baseline = PAD.top + plotH
  const showLabels = n <= 10

  const geo = points.map((p, i) => {
    const h = (p.sales / max) * plotH
    const cx = PAD.left + band * i + band / 2
    return { cx, x: cx - barW / 2, y: baseline - h, h }
  })
  const tip = active !== null ? { p: points[active], g: geo[active] } : null

  return (
    <div class="chart">
      <svg
        viewBox={`0 0 ${W} ${height}`}
        role="img"
        aria-label={`${t.chartLabel}: ${points.map((p) => `${full.format(p.day)} ${rs(p.sales)}`).join(', ')}`}
        onPointerLeave={() => setActive(null)}
      >
        <line x1={PAD.left} x2={W - PAD.right} y1={baseline} y2={baseline} class="chart-base" />
        {geo.map((g, i) => (
          <path
            key={i}
            d={columnPath(g.x, g.y, barW, g.h)}
            class={`chart-bar ${active !== null && active !== i ? 'dim' : ''}`}
          />
        ))}
        {geo.map((g, i) => {
          const isToday = i === n - 1
          if (!(isToday || i === best) || points[i].sales <= 0 || active === i) return null
          return (
            <text key={`v${i}`} x={g.cx} y={g.y - 7} class="chart-value" text-anchor="middle">
              {shortLabel(points[i].sales)}
            </text>
          )
        })}
        {showLabels &&
          points.map((p, i) => (
            <text
              key={`d${i}`}
              x={geo[i].cx}
              y={height - 9}
              class={`chart-day ${i === n - 1 ? 'today' : ''}`}
              text-anchor="middle"
            >
              {i === n - 1 ? t.todayWord : day.format(p.day)}
            </text>
          ))}
        {/* Hit targets are the whole band, much bigger than the bar. */}
        {geo.map((_, i) => (
          <rect
            key={`h${i}`}
            x={PAD.left + band * i}
            y={0}
            width={band}
            height={height}
            fill="transparent"
            onPointerEnter={() => setActive(i)}
            onClick={() => setActive(active === i ? null : i)}
          />
        ))}
      </svg>
      {tip && (
        <div
          class="chart-tip"
          style={{
            left: `${(tip.g.cx / W) * 100}%`,
            top: `${(Math.max(tip.g.y, PAD.top) / height) * 100}%`,
          }}
          role="status"
        >
          <span class="chart-tip-day">{full.format(tip.p.day)}</span>
          <strong>{rs(tip.p.sales)}</strong>
        </div>
      )}
      <table class="sr-only">
        <caption>{t.chartLabel}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.day}>
              <th scope="row">{full.format(p.day)}</th>
              <td>{rs(p.sales)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
