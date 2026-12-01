/**
 * Birthday greeting cards, drawn as SVG so the same markup previews on the page
 * and turns into a PNG for sharing. Square, 1080 × 1080: the size WhatsApp
 * shows best. Fonts are system ones, since an SVG drawn to a canvas cannot load
 * web fonts.
 */

export const CARD_DESIGNS = [
  {
    id: "celebration",
    label: "Celebration",
    swatch: "linear-gradient(135deg,#312e81,#7c3aed,#db2777)",
  },
  {
    id: "elegant",
    label: "Elegant gold",
    swatch: "linear-gradient(135deg,#fffaf0,#f3e3b5)",
  },
  {
    id: "sunshine",
    label: "Sunshine",
    swatch: "linear-gradient(135deg,#f59e0b,#f97316,#e11d48)",
  },
] as const

export type CardDesign = (typeof CARD_DESIGNS)[number]["id"]

export type CardData = {
  name: string
  wish: string
  company: string
  phone: string
  /** A data: URI, or "" for none. */
  logo: string
}

export const DEFAULT_WISH =
  "May this special day bring you happiness, good health and prosperity. Thank you for being a valued member of our family."

const SIZE = 1080
const C = SIZE / 2
const SERIF = "Georgia, 'Times New Roman', serif"
const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif"

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

/** Word-wraps to at most `maxLines` lines of about `width` characters. */
function wrap(text: string, width: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean)
  const lines: string[] = []
  let line = ""
  for (const w of words) {
    if ((line + " " + w).trim().length > width && line) {
      lines.push(line)
      line = w
      if (lines.length === maxLines) break
    } else line = (line + " " + w).trim()
  }
  if (lines.length < maxLines && line) lines.push(line)
  if (
    lines.length === maxLines &&
    words.join(" ").length > lines.join(" ").length
  ) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "…"
  }
  return lines
}

/** A font size that keeps the name on one line inside the card. */
const nameSize = (name: string, max: number) =>
  Math.round(Math.min(max, 900 / Math.max(1, name.length * 0.6)))

/** Seeded scatter, so a design looks the same on every render. */
function scatter(count: number, seed: number) {
  let s = seed
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280
  return Array.from({ length: count }, () => ({
    x: rnd(),
    y: rnd(),
    r: rnd(),
    k: rnd(),
  }))
}

function logoBlock(
  logo: string,
  cx: number,
  cy: number,
  r: number,
  ring: string
) {
  if (!logo) return ""
  return `
  <circle cx="${cx}" cy="${cy}" r="${r + 8}" fill="${ring}"/>
  <clipPath id="logoClip"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/>
  <image href="${logo}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" clip-path="url(#logoClip)" preserveAspectRatio="xMidYMid slice"/>`
}

function textLines(lines: string[], y: number, gap: number, attrs: string) {
  return lines
    .map(
      (l, i) =>
        `<text x="${C}" y="${y + i * gap}" text-anchor="middle" ${attrs}>${esc(l)}</text>`
    )
    .join("")
}

function celebration(d: CardData) {
  const confetti = scatter(70, 7)
    .map(({ x, y, r, k }) => {
      const colors = ["#fcd34d", "#f9a8d4", "#67e8f9", "#ffffff", "#c4b5fd"]
      const fill = colors[Math.floor(k * colors.length)]
      const px = x * SIZE
      const py = y * SIZE
      // Keep the middle clear for the words.
      if (px > 150 && px < 930 && py > 180 && py < 900) return ""
      return k > 0.5
        ? `<rect x="${px}" y="${py}" width="${10 + r * 12}" height="${5 + r * 6}" rx="2" fill="${fill}" opacity="0.9" transform="rotate(${r * 180} ${px} ${py})"/>`
        : `<circle cx="${px}" cy="${py}" r="${4 + r * 7}" fill="${fill}" opacity="0.85"/>`
    })
    .join("")
  const balloon = (x: number, y: number, fill: string) => `
    <path d="M${x} ${y + 92} q -18 60 6 120 q 20 50 -4 110" stroke="#ffffff" stroke-opacity="0.6" stroke-width="3" fill="none"/>
    <ellipse cx="${x}" cy="${y}" rx="66" ry="84" fill="${fill}"/>
    <ellipse cx="${x - 22}" cy="${y - 30}" rx="14" ry="24" fill="#fff" opacity="0.35"/>
    <path d="M${x - 10} ${y + 82} l10 14 l10 -14 z" fill="${fill}"/>`
  const wish = wrap(d.wish, 46, 4)
  return `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1e1b4b"/><stop offset="0.5" stop-color="#6d28d9"/><stop offset="1" stop-color="#db2777"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.45" r="0.55">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.18"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#glow)"/>
  ${confetti}
  ${balloon(120, 250, "#f472b6")}${balloon(965, 300, "#fbbf24")}
  ${logoBlock(d.logo, C, 150, 62, "#fcd34d")}
  <text x="${C}" y="${d.logo ? 262 : 150}" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="700" letter-spacing="4" fill="#ffffff" fill-opacity="0.9">${esc(d.company.toUpperCase())}</text>
  <text x="${C}" y="400" text-anchor="middle" font-family="${SERIF}" font-style="italic" font-size="118" fill="#fcd34d">Happy</text>
  <text x="${C}" y="530" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="150" fill="#ffffff">Birthday</text>
  <rect x="${C - 70}" y="568" width="140" height="5" rx="2.5" fill="#fcd34d"/>
  <text x="${C}" y="660" text-anchor="middle" font-family="${SANS}" font-weight="700" font-size="${nameSize(d.name, 72)}" fill="#ffffff">${esc(d.name)}</text>
  ${textLines(wish, 735, 48, `font-family="${SANS}" font-size="33" fill="#ffffff" fill-opacity="0.88"`)}
  ${
    d.phone
      ? `<rect x="${C - 250}" y="960" width="500" height="70" rx="35" fill="#ffffff" fill-opacity="0.14"/>
  <text x="${C}" y="1006" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="600" fill="#ffffff">${esc(d.phone)}</text>`
      : ""
  }`
}

function elegant(d: CardData) {
  const gold = "#b8860b"
  const dots = scatter(40, 3)
    .map(({ x, y, r }) => {
      const px = 80 + x * 920
      const py = 80 + y * 920
      if (px > 140 && px < 940 && py > 140 && py < 940) return ""
      return `<circle cx="${px}" cy="${py}" r="${2 + r * 4}" fill="${gold}" opacity="${0.35 + r * 0.4}"/>`
    })
    .join("")
  const corner = (x: number, y: number, sx: number, sy: number) =>
    `<path transform="translate(${x} ${y}) scale(${sx} ${sy})" d="M0 90 Q0 0 90 0 M18 90 Q18 18 90 18 M0 140 L0 90 M90 0 L140 0" stroke="${gold}" stroke-width="4" fill="none"/>`
  const wish = wrap(d.wish, 44, 4)
  return `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fffdf7"/><stop offset="1" stop-color="#f6ead0"/>
    </linearGradient>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>
  ${dots}
  <rect x="40" y="40" width="1000" height="1000" fill="none" stroke="${gold}" stroke-width="3"/>
  <rect x="58" y="58" width="964" height="964" fill="none" stroke="${gold}" stroke-width="1.5" stroke-opacity="0.6"/>
  ${corner(80, 80, 1, 1)}${corner(1000, 80, -1, 1)}${corner(80, 1000, 1, -1)}${corner(1000, 1000, -1, -1)}
  ${logoBlock(d.logo, C, 175, 60, gold)}
  <text x="${C}" y="${d.logo ? 285 : 175}" text-anchor="middle" font-family="${SANS}" font-size="28" font-weight="700" letter-spacing="5" fill="#1e293b">${esc(d.company.toUpperCase())}</text>
  <text x="${C}" y="420" text-anchor="middle" font-family="${SERIF}" font-style="italic" font-size="112" fill="${gold}">Happy Birthday</text>
  <path d="M${C - 160} 465 H${C - 20} M${C + 20} 465 H${C + 160}" stroke="${gold}" stroke-width="2"/>
  <path d="M${C} 452 l12 13 l-12 13 l-12 -13 z" fill="${gold}"/>
  <text x="${C}" y="555" text-anchor="middle" font-family="${SANS}" font-size="30" fill="#475569">Dear</text>
  <text x="${C}" y="640" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="${nameSize(d.name, 76)}" fill="#1e293b">${esc(d.name)}</text>
  ${textLines(wish, 725, 48, `font-family="${SANS}" font-size="32" fill="#334155"`)}
  ${d.phone ? `<text x="${C}" y="975" text-anchor="middle" font-family="${SANS}" font-size="28" font-weight="600" fill="${gold}">${esc(d.phone)}</text>` : ""}`
}

function sunshine(d: CardData) {
  const flags = Array.from({ length: 13 }, (_, i) => {
    const colors = ["#fde047", "#ffffff", "#22d3ee", "#a3e635", "#f0abfc"]
    const x = i * 90 - 30
    const sag = Math.sin((i / 12) * Math.PI) * 50
    return `<path d="M${x} ${40 + sag * 0.9} L${x + 90} ${40 + Math.sin(((i + 1) / 12) * Math.PI) * 45} L${x + 45} ${130 + sag}" fill="${colors[i % colors.length]}" opacity="0.95"/>`
  }).join("")
  const stars = scatter(26, 11)
    .map(({ x, y, r }) => {
      const px = x * SIZE
      const py = 180 + y * 860
      if (px > 140 && px < 940 && py > 200 && py < 920) return ""
      const s = 10 + r * 14
      return `<path transform="translate(${px} ${py}) scale(${s / 10})" d="M0 -10 L2.9 -3.1 L10 -3.1 L4.3 1.2 L6.2 8 L0 4 L-6.2 8 L-4.3 1.2 L-10 -3.1 L-2.9 -3.1 Z" fill="#fff" opacity="0.8"/>`
    })
    .join("")
  const wish = wrap(d.wish, 44, 4)
  return `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f59e0b"/><stop offset="0.55" stop-color="#f97316"/><stop offset="1" stop-color="#e11d48"/>
    </linearGradient>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>
  <path d="M-30 40 Q${C} 150 1110 40" stroke="#7c2d12" stroke-opacity="0.5" stroke-width="3" fill="none"/>
  ${flags}${stars}
  <rect x="110" y="215" width="860" height="720" rx="44" fill="#ffffff" fill-opacity="0.96"/>
  ${logoBlock(d.logo, C, 215, 58, "#ffffff")}
  <text x="${C}" y="${d.logo ? 325 : 290}" text-anchor="middle" font-family="${SANS}" font-size="26" font-weight="700" letter-spacing="4" fill="#9a3412">${esc(d.company.toUpperCase())}</text>
  <text x="${C}" y="445" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="92" fill="#ea580c">Happy Birthday!</text>
  <text x="${C}" y="560" text-anchor="middle" font-family="${SANS}" font-weight="800" font-size="${nameSize(d.name, 70)}" fill="#1f2937">${esc(d.name)}</text>
  <rect x="${C - 60}" y="590" width="120" height="6" rx="3" fill="#f97316"/>
  ${textLines(wish, 670, 48, `font-family="${SANS}" font-size="32" fill="#374151"`)}
  ${d.phone ? `<text x="${C}" y="1010" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="700" fill="#ffffff">${esc(d.phone)}</text>` : ""}`
}

/** The card as a standalone SVG document. */
export function cardSvg(design: CardDesign, data: CardData): string {
  const body =
    design === "elegant"
      ? elegant(data)
      : design === "sunshine"
        ? sunshine(data)
        : celebration(data)
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${body}</svg>`
}

export const svgDataUri = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

/** Browser only: the card as a PNG file, ready to share or download. */
export async function cardPng(
  design: CardDesign,
  data: CardData,
  filename: string
): Promise<File> {
  const img = new Image()
  img.src = svgDataUri(cardSvg(design, data))
  await img.decode()
  const canvas = document.createElement("canvas")
  canvas.width = SIZE
  canvas.height = SIZE
  canvas.getContext("2d")!.drawImage(img, 0, 0, SIZE, SIZE)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not draw the card"))),
      "image/png"
    )
  )
  return new File([blob], filename, { type: "image/png" })
}
