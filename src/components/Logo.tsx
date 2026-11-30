/** The Munshi mark: a voice bubble on a bahi-khata red cover, with a rupee coin. */
export function Logo({ size = 40, title = 'Munshi' }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label={title} class="logo-mark">
      <defs>
        <linearGradient id="lg-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#a3302c" />
          <stop offset="1" stop-color="#5a1212" />
        </linearGradient>
        <linearGradient id="lg-coin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ff9a4a" />
          <stop offset="1" stop-color="#e0520a" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill="url(#lg-bg)" />
      <path
        d="M60 96h8M60 160h8M60 224h8M60 288h8M60 352h8M60 416h8"
        stroke="#f2c38b"
        stroke-width="10"
        stroke-linecap="round"
        opacity=".55"
      />
      <path
        d="M124 108h268a40 40 0 0 1 40 40v164a40 40 0 0 1-40 40H226l-74 60v-60h-28a40 40 0 0 1-40-40V148a40 40 0 0 1 40-40z"
        fill="#fff4e6"
      />
      <g fill="#7a1f1f">
        <rect x="148" y="202" width="28" height="56" rx="14" />
        <rect x="194" y="170" width="28" height="120" rx="14" />
        <rect x="240" y="142" width="28" height="176" rx="14" />
        <rect x="286" y="180" width="28" height="100" rx="14" />
        <rect x="332" y="210" width="28" height="40" rx="14" />
      </g>
      <circle cx="374" cy="368" r="82" fill="url(#lg-coin)" stroke="#5a1212" stroke-width="14" />
      <path
        d="M338 324h72M338 349h72M353 324c36 0 36 50 0 50h-13l55 48"
        stroke="#fff"
        stroke-width="15"
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  )
}

export function Wordmark({ size = 34 }: { size?: number }) {
  return (
    <span class="wordmark" style={{ fontSize: `${size}px` }}>
      <span class="wm-hi">मुंशी</span>
      <span class="wm-en">Munshi</span>
    </span>
  )
}
