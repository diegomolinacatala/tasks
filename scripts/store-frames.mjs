// Plantillas de las capturas de la App Store: una página de papelería (doble filete de oro alrededor,
// el número de la captura en romanos como marca de agua), el titular en serif a la izquierda, el iPhone
// con la app real dentro, un poco girado y asomando por abajo, y un detalle que sale del marco (un
// aviso, la tarjeta del horario, los widgets). Todo en 440 × 956 px CSS, que a 3x son los 1320 × 2868 px
// del iPhone de 6,9".

import { encode } from 'uqr'
import { GOLD, INK } from './brand.mjs'

export const FONTS =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400..700;1,8..60,400..700&display=block'

/** Fondos: papel, arena y azul noche, alternados para que la tira tenga ritmo. */
const THEMES = {
  paper: { bg: '#f4efe6', glow: '#fbf8f2', title: INK, accent: '#8a5a2c', sub: '#5a544a', rule: GOLD, mark: '#8a5a2c' },
  sand: { bg: '#e9dfcc', glow: '#f5eee1', title: INK, accent: '#8a5a2c', sub: '#5a544a', rule: '#b8945e', mark: '#8a5a2c' },
  night: { bg: '#141b2e', glow: '#26304a', title: '#f4efe6', accent: '#d6b07f', sub: '#b3aa9a', rule: '#d6b07f', mark: '#d6b07f' },
}

const BASE_CSS = `
*{box-sizing:border-box;margin:0}
html,body{width:440px;height:956px;overflow:hidden}
body{position:relative;font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased}
.bg{position:absolute;inset:0}
.grain{position:absolute;inset:0;opacity:.35;mix-blend-mode:multiply;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .3 0 0 0 0 .22 0 0 0 0 .12 0 0 0 .09 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
.rule{position:absolute;border-radius:6px;pointer-events:none}
.rule--outer{inset:14px;border:1px solid}
.rule--inner{inset:19px;border:.5px solid}
.mark{position:absolute;right:30px;top:22px;font-family:'Source Serif 4',serif;font-style:italic;font-weight:400;font-size:150px;line-height:1;letter-spacing:-.04em;opacity:.085}
.head{position:absolute;left:0;right:0;top:66px;padding:0 38px}
.kicker{display:flex;align-items:center;gap:10px;font:600 11px/1 Inter;letter-spacing:.2em;text-transform:uppercase}
.kicker b{font:italic 400 15px 'Source Serif 4',serif;letter-spacing:.04em;text-transform:none}
.kicker i{display:block;width:22px;height:1px}
h1{margin-top:16px;font-family:'Source Serif 4',serif;font-optical-sizing:auto;font-weight:600;font-size:45px;line-height:1.02;letter-spacing:-.02em;max-width:360px}
h1 em{font-weight:500;font-style:italic}
.sub{margin-top:14px;max-width:330px;font:400 14.5px/1.42 Inter}
.device{position:absolute;left:50%;width:322px;height:678px;margin-left:-161px;border-radius:56px;padding:9px;background:linear-gradient(145deg,#2a2d35,#0d0f14 40%,#23262e);box-shadow:inset 0 0 0 1.5px #474b55,0 50px 90px rgba(20,27,46,.38),0 16px 32px rgba(20,27,46,.2)}
.screen{position:relative;width:100%;height:100%;border-radius:47px;overflow:hidden;background:#f4efe6}
.screen img{display:block;width:100%}
.island{position:absolute;top:11px;left:50%;width:92px;height:27px;margin-left:-46px;border-radius:20px;background:#000}
.status{position:absolute;top:15px;left:0;right:0;display:flex;justify-content:space-between;padding:0 28px 0 33px;font:600 13.5px Inter}
.status svg{display:block}
.float{position:absolute;z-index:3}
.card{border-radius:22px;background:#fbf8f2;box-shadow:0 26px 56px rgba(20,27,46,.3),0 0 0 1px rgba(78,58,34,.1)}
`

/** Barra de estado del iPhone, en tinta o en marfil (captura en modo oscuro). */
const statusBar = (ink) => `<div class="status" style="color:${ink}"><span>9:41</span><span style="display:flex;gap:5px;align-items:center">
<svg width="17" height="11" viewBox="0 0 17 11"><g fill="${ink}"><rect x="0" y="7" width="3" height="4" rx=".8"/><rect x="4.5" y="5" width="3" height="6" rx=".8"/><rect x="9" y="2.5" width="3" height="8.5" rx=".8"/><rect x="13.5" y="0" width="3" height="11" rx=".8"/></g></svg>
<svg width="15" height="11" viewBox="0 0 15 11"><path fill="${ink}" d="M7.5 2.2c2.1 0 4 .8 5.4 2.1l1.1-1.1C12.3 1.6 10 .6 7.5.6S2.7 1.6 1 3.2l1.1 1.1C3.5 3 5.4 2.2 7.5 2.2Zm0 3.2c1.2 0 2.3.5 3.1 1.2l1.1-1.1C10.6 4.5 9.1 3.8 7.5 3.8S4.4 4.5 3.3 5.5l1.1 1.1c.8-.7 1.9-1.2 3.1-1.2Zm0 3.2c-.4 0-.8.2-1.1.4l1.1 1.2 1.1-1.2c-.3-.2-.7-.4-1.1-.4Z"/></svg>
<svg width="25" height="12" viewBox="0 0 25 12"><rect x=".5" y=".5" width="21" height="11" rx="3.2" fill="none" stroke="${ink}" opacity=".45"/><rect x="2" y="2" width="16" height="8" rx="2" fill="${ink}"/><rect x="22.6" y="4" width="1.6" height="4" rx=".8" fill="${ink}" opacity=".45"/></svg>
</span></div>`

/**
 * El iPhone con una captura de la app dentro. `tilt`: grados de giro (un poco a cada lado, alternando
 * entre capturas). `blurred`: la app difuminada detrás, como cuando se mantiene pulsado un aviso.
 * `dark`: la app en modo oscuro (barra de estado en marfil). `scale` y `shift` (px a un lado): más pequeño y
 * apartado, cuando comparte la captura con el ordenador.
 */
export function device(screenshot, top, { tilt = 0, blurred = false, dark = false, scale = 1, shift = 0 } = {}) {
  const img = blurred
    ? `<img src="${screenshot}" alt="" style="filter:blur(7px) saturate(.9) brightness(.92);transform:scale(1.06)">`
    : `<img src="${screenshot}" alt="">`
  const screen = dark ? 'background:#121828' : ''
  return `<div class="device" style="top:${top}px;transform-origin:50% 0;transform:translateX(${shift}px) rotate(${tilt}deg) scale(${scale})"><div class="screen" style="${screen}">${img}${statusBar(dark ? '#ece4d4' : INK)}<div class="island"></div></div></div>`
}

/** Aviso de iOS (con los botones si se mantiene pulsado). */
export function notification({ icon, title, body, when = 'ahora', actions = [], style = '' }) {
  const buttons = actions.length
    ? `<div style="margin-top:8px;border-radius:18px;overflow:hidden;background:rgba(250,248,244,.97);-webkit-backdrop-filter:blur(24px);backdrop-filter:blur(24px);box-shadow:0 18px 40px rgba(20,27,46,.25)">${actions
        .map(
          (label, i) =>
            `<div style="padding:13px 18px;font:500 15px Inter;color:${INK};${i ? 'border-top:1px solid rgba(20,27,46,.1)' : ''}">${label}</div>`,
        )
        .join('')}</div>`
    : ''
  return `<div class="float" style="${style}">
  <div style="display:flex;gap:11px;padding:12px 14px;border-radius:20px;background:rgba(250,248,244,.97);-webkit-backdrop-filter:blur(24px);backdrop-filter:blur(24px);box-shadow:0 22px 48px rgba(20,27,46,.28),0 0 0 .5px rgba(20,27,46,.08)">
    <img src="${icon}" style="width:36px;height:36px;border-radius:9px;flex:none" alt="">
    <div style="flex:1;min-width:0">
      <div style="display:flex;justify-content:space-between;font:600 13.5px Inter;color:${INK}"><span>${title}</span><span style="font-weight:400;color:#8a8579;font-size:12.5px">${when}</span></div>
      <div style="margin-top:2px;font:400 13.5px/1.3 Inter;color:#2b3350">${body}</div>
    </div>
  </div>${buttons}</div>`
}

/** La tarea que sale de la frase, como tarjeta que flota sobre la app: lo que se gana, a la vista. */
export function resultCard(title, chips, style = 'right:16px;top:600px;width:268px;transform:rotate(-2deg)') {
  const pills = chips
    .map(
      (chip) =>
        `<span style="display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:999px;background:rgba(138,90,44,.12);color:#8a5a2c;font:600 13.5px Inter;white-space:nowrap">${chip}</span>`,
    )
    .join('')
  return `<div class="float card" style="${style};padding:16px 18px">
    <div style="display:flex;gap:12px;align-items:flex-start">
      <span style="flex:none;margin-top:3px;width:21px;height:21px;border-radius:50%;border:1.5px solid rgba(78,58,34,.3)"></span>
      <div style="min-width:0">
        <div style="font:600 20px/1.2 'Source Serif 4',serif;color:${INK}">${title}</div>
        <div style="margin-top:9px;display:flex;flex-wrap:wrap;gap:6px">${pills}</div>
      </div>
    </div>
  </div>`
}

/**
 * La tarjeta de soltar en el horario (`SlotCard`): la hora en serif, «Listo», la cinta de horas bajo
 * su aguja (con lo ocupado sombreado y lo que dura en tinta) y las píldoras de duración. `english` rotula las
 * horas como la app en inglés: «2 PM», cada dos.
 */
export function slotCard({ title, time, ok, pills, picked, hours, busy, start, duration, english, style }) {
  const PX = 48
  const left = (h) => (h - hours[0]) * PX
  const label = (h) => (!english ? String(h) : h % 2 ? '' : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`)
  const ticks = []
  for (let h = hours[0]; h <= hours[1]; h += 0.25) {
    const major = Number.isInteger(h)
    ticks.push(`<i style="position:absolute;left:${left(h)}px;top:${major ? 8 : 12}px;width:1px;height:${major ? 12 : 6}px;background:${major ? 'rgba(78,58,34,.55)' : 'rgba(78,58,34,.28)'}"></i>`)
    if (major) ticks.push(`<span style="position:absolute;left:${left(h)}px;top:30px;transform:translateX(-50%);white-space:nowrap;font:400 11px 'Source Serif 4',serif;color:#7d7466">${label(h)}</span>`)
  }
  const shade = busy.map(([a, b]) => `<i style="position:absolute;left:${left(a)}px;width:${left(b) - left(a)}px;top:8px;height:26px;border-radius:4px;background:rgba(138,90,44,.12)"></i>`).join('')
  const ink = `<i style="position:absolute;left:${left(start)}px;width:${(duration / 60) * PX}px;top:19px;height:4px;border-radius:2px;background:${INK};opacity:.85"></i>`
  const needle = `<i style="position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:#8a5a2c"></i><i style="position:absolute;left:50%;top:-1px;width:10px;height:10px;margin-left:-5px;border-radius:50%;background:#8a5a2c"></i>`
  const shift = 118 - left(start)
  const chips = pills
    .map(
      (label, i) =>
        `<span style="padding:6px 11px;border-radius:999px;font:600 12.5px Inter;white-space:nowrap;${i === picked ? `background:${INK};color:#f4efe6` : 'color:#1b2540;box-shadow:inset 0 0 0 1px rgba(78,58,34,.22)'}">${label}</span>`,
    )
    .join('')
  return `<div class="float card" style="${style};padding:12px 14px 13px">
    <div style="font:600 15px Inter;color:${INK}">${title}</div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px">
      <span style="font:400 26px 'Source Serif 4',serif;color:${INK};text-decoration:underline dotted rgba(138,90,44,.5);text-underline-offset:5px">${time}</span>
      <span style="display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;background:${INK};color:#f4efe6;font:600 13px Inter">✓ ${ok}</span>
    </div>
    <div style="position:relative;height:50px;margin-top:8px;border-radius:10px;background:#f4efe6;box-shadow:inset 0 0 0 1px rgba(78,58,34,.12);overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 14px),transparent)">
      <div style="position:absolute;left:${shift}px;top:0;height:100%">${shade}${ticks.join('')}${ink}</div>
      ${needle}
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">${chips}</div>
  </div>`
}

/**
 * Lo que se escribe en la cesta y lo que sale: la frase (con sus comillas), en cursiva, y debajo sus filas,
 * cada una con su círculo y, si la lleva, su cantidad en una píldora.
 */
export function basketCard({ phrase, rows, style }) {
  const items = rows
    .map(
      ([name, qty], i) =>
        `<div style="display:flex;align-items:center;gap:11px;padding:7px 0;${i ? 'border-top:1px solid rgba(78,58,34,.1)' : ''}">
      <span style="flex:none;width:19px;height:19px;border-radius:50%;border:1.5px solid rgba(78,58,34,.3)"></span>
      <span style="flex:1;font:500 15px Inter;color:${INK}">${name}</span>
      ${qty ? `<span style="padding:3px 9px;border-radius:999px;background:rgba(138,90,44,.12);color:#8a5a2c;font:600 12px Inter">${qty}</span>` : ''}
    </div>`,
    )
    .join('')
  return `<div class="float card" style="${style};padding:12px 16px 6px">
    <div style="font:italic 400 16px/1.3 'Source Serif 4',serif;color:#5a544a">${phrase}</div>
    <div style="display:flex;align-items:center;gap:8px;margin:7px 0 1px;color:#b8945e"><i style="flex:1;height:1px;background:currentColor;opacity:.6"></i><span style="font:600 12px Inter">↓</span><i style="flex:1;height:1px;background:currentColor;opacity:.6"></i></div>
    ${items}
  </div>`
}

/**
 * Un portátil con la app de escritorio: la pantalla (con la barra del navegador y su dirección) y la base.
 * `width`: el ancho de la pantalla con su marco; puede salirse de la página por un lado.
 */
export function laptop(screenshot, { url, top, left, width, tilt = 0 }) {
  return `<div class="float" style="left:${left}px;top:${top}px;width:${width}px;transform:rotate(${tilt}deg);z-index:2">
    <div style="padding:9px 9px 11px;border-radius:16px 16px 6px 6px;background:linear-gradient(145deg,#2a2d35,#0d0f14 40%,#23262e);box-shadow:inset 0 0 0 1.5px #474b55,0 40px 80px rgba(20,27,46,.4)">
      <div style="border-radius:6px;overflow:hidden;background:#f4efe6">
        <div style="display:flex;align-items:center;gap:5px;height:20px;padding:0 9px;background:#e9e2d4;border-bottom:1px solid rgba(78,58,34,.12)">
          <i style="width:7px;height:7px;border-radius:50%;background:#d8cfbf"></i><i style="width:7px;height:7px;border-radius:50%;background:#d8cfbf"></i><i style="width:7px;height:7px;border-radius:50%;background:#d8cfbf"></i>
          <span style="margin-left:14px;padding:2px 12px;border-radius:6px;background:#f8f4ec;font:500 9.5px Inter;color:#5a544a">${url}</span>
        </div>
        <img src="${screenshot}" alt="" style="display:block;width:100%">
      </div>
    </div>
    <div style="height:12px;margin:0 -6%;border-radius:0 0 14px 14px;background:linear-gradient(#c9ccd3,#8e929b);box-shadow:0 18px 30px rgba(20,27,46,.3)"></div>
  </div>`
}

/** Un QR de verdad en SVG (tinta sobre papel), para las tarjetas de invitar y de vincular. */
export function qrSvg(value, size) {
  const qr = encode(value, { ecc: 'M', border: 1 })
  let d = ''
  qr.data.forEach((row, y) => row.forEach((dark, x) => (d += dark ? `M${x} ${y}h1v1h-1z` : '')))
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${qr.size} ${qr.size}" shape-rendering="crispEdges"><rect width="${qr.size}" height="${qr.size}" fill="#fbf8f2"/><path d="${d}" fill="${INK}"/></svg>`
}

/**
 * Invitar a una cesta compartida: su nombre, quién está (iniciales en serif), el código y el enlace. Lo que
 * se añade no lleva nombre: los nombres solo salen aquí, en los miembros.
 */
export function inviteCard({ title, members, scan, link, style }) {
  const people = members
    .map(
      (name) =>
        `<span style="display:inline-flex;align-items:center;gap:6px;font:500 13px Inter;color:#5a544a"><i style="display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:#ede6d9;box-shadow:inset 0 0 0 1px rgba(184,150,106,.5);font:italic 500 13px 'Source Serif 4',serif;color:${INK}">${name[0]}</i>${name}</span>`,
    )
    .join('')
  return `<div class="float card" style="${style};padding:14px 16px 15px">
    <div style="font:600 11px Inter;letter-spacing:.16em;text-transform:uppercase;color:#8a5a2c">${title}</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px 12px;margin-top:10px">${people}</div>
    <div style="display:flex;align-items:center;gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid rgba(78,58,34,.12)">
      <div style="flex:none;padding:4px;border-radius:8px;background:#fbf8f2;box-shadow:inset 0 0 0 1px rgba(78,58,34,.14)">${qrSvg('https://diegomolinacatala.github.io/tasks/#join=demo', 64)}</div>
      <div style="font:400 13px/1.35 Inter;color:#5a544a">${scan}<div style="display:inline-flex;align-items:center;gap:6px;margin-top:8px;padding:6px 12px;border-radius:999px;background:${INK};color:#f4efe6;font:600 12.5px Inter">${link}</div></div>
    </div>
  </div>`
}

/**
 * La barra de escribir una nota: «Aa», casillas (encendidas), sangrías y, marcado, el botón que pasa la línea a las
 * tareas. Los trazos son los de `components/notes/icons.tsx`.
 */
export function noteTools({ style }) {
  const icon = (paths, color) =>
    `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
  const key = (content, on = false) =>
    `<span style="display:grid;place-items:center;width:44px;height:42px;border-radius:11px;${on ? 'background:rgba(138,90,44,.13);box-shadow:inset 0 0 0 1.5px rgba(138,90,44,.38)' : ''}">${content}</span>`
  return `<div class="float card" style="${style};display:flex;align-items:center;justify-content:space-between;padding:6px 8px">
    ${key(`<span style="font:400 21px 'Source Serif 4',serif;color:${INK}">Aa</span>`)}
    ${key(icon('<circle cx="6" cy="7" r="2.5"/><path d="M12 7h8.5M12 17h8.5"/><path d="m3.7 17 1.7 1.8 3.2-3.6"/>', '#8a5a2c'))}
    ${key(icon('<path d="M3.5 5.5h17M10.5 12h10M3.5 18.5h17M6.3 9.5 3.5 12l2.8 2.5"/>', INK))}
    ${key(icon('<path d="M3.5 5.5h17M10.5 12h10M3.5 18.5h17M3.5 9.5 6.3 12l-2.8 2.5"/>', INK))}
    ${key(icon('<circle cx="8.5" cy="12" r="4.75"/><path d="m6.6 12 1.4 1.5 2.5-2.9"/><path d="M16 12h5M18.5 9.5v5"/>', '#8a5a2c'), true)}
  </div>`
}

/** Vinculados: la marca de que van a la par, con el candado del cifrado. */
export function linkedPill({ text, style }) {
  return `<div class="float" style="${style};display:inline-flex;align-items:center;gap:8px;padding:10px 16px 10px 13px;border-radius:999px;background:#f4efe6;color:#8a5a2c;font:600 14px Inter;box-shadow:0 18px 40px rgba(20,27,46,.3),0 0 0 1px rgba(78,58,34,.12)">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>${text}
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/></svg>
  </div>`
}

/** Tres líneas en versalitas con un punto de oro delante: lo que no hay. */
export function creed(lines, color, style) {
  return `<div class="float" style="${style};display:flex;flex-direction:column;gap:10px">${lines
    .map((line) => `<div style="display:flex;align-items:center;gap:10px;font:600 12px Inter;letter-spacing:.16em;text-transform:uppercase;color:${color}"><i style="width:5px;height:5px;border-radius:50%;background:${GOLD}"></i>${line}</div>`)
    .join('')}</div>`
}

/** Página completa: fondo, el doble filete, la marca de agua con el número, el titular y el contenido. */
export function frame({ theme = 'paper', numeral, kicker, title, sub, content }) {
  const t = THEMES[theme]
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${FONTS}"><style>${BASE_CSS}</style></head>
<body style="background:${t.bg}">
  <div class="bg" style="background:radial-gradient(120% 70% at 50% 18%,${t.glow} 0%,${t.bg} 62%)"></div>
  <div class="grain"></div>
  <div class="rule rule--outer" style="border-color:${t.rule};opacity:.55"></div>
  <div class="rule rule--inner" style="border-color:${t.rule};opacity:.4"></div>
  <div class="mark" style="color:${t.mark}">${numeral}</div>
  <div class="head">
    <div class="kicker" style="color:${t.accent}"><b>${numeral}</b><i style="background:${t.rule}"></i>${kicker}</div>
    <h1 style="color:${t.title}">${title.replace(/\*(.+?)\*/g, `<em style="color:${t.accent}">$1</em>`)}</h1>
    <p class="sub" style="color:${t.sub}">${sub}</p>
  </div>
  ${content}
</body></html>`
}

/** Espera a la letra y a las imágenes antes de fotografiar. */
export const READY = `(async () => {
  const link = document.querySelector('link[rel=stylesheet]')
  if (link && !link.sheet) await new Promise((r) => { link.onload = r; link.onerror = r })
  await Promise.all(['600 45px "Source Serif 4"', 'italic 500 45px "Source Serif 4"', 'italic 400 150px "Source Serif 4"', '400 14px Inter', '600 14px Inter'].map((f) => document.fonts.load(f)))
  await document.fonts.ready
  await Promise.all([...document.images].map((img) => img.decode().catch(() => {})))
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  return true
})()`
