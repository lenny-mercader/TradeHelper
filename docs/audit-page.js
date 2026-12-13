// Audit outillé d'une page (critères A1, A2, B1, B2, B3, B5, D1, G3, I5, K1, et M1, M2, M5, M6, M8
// sous 768 px de large).
// À coller dans la console du navigateur, sur la page à vérifier. Renvoie un rapport JSON.
(() => {
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    // Content of a closed <details> keeps a box in Chrome but is not shown.
    if (el.closest('details:not([open])') && !el.closest('summary')) return false
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05
  }
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }
  }
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const blend = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  })
  // Effective background: stack of ancestor backgrounds, blended down to the page.
  const background = (el) => {
    const layers = []
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor)
      if (c && c.a > 0) layers.push(c)
      if (c && c.a === 1) break
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 }
    for (const c of layers.reverse()) bg = blend(c, bg)
    return bg
  }
  const ratio = (a, b) => {
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x)
    return (l1 + 0.05) / (l2 + 0.05)
  }
  const label = (el) => {
    const t = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ')
    return `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} « ${t.slice(0, 40)} »`
  }

  // B1, B3, B5: every element holding its own text.
  const contrast = []
  const tiny = []
  const caps = []
  const seen = new Set()
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || ['SCRIPT', 'STYLE', 'SVG', 'PATH'].includes(el.tagName)) continue
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim()
    if (!own) continue
    const cs = getComputedStyle(el)
    const size = parseFloat(cs.fontSize)
    const fg = parse(cs.color)
    if (!fg) continue
    const bg = background(el)
    const r = ratio(blend(fg, bg), bg)
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700)
    const need = large ? 3 : 4.5
    const key = `${cs.color}|${size}|${own.slice(0, 20)}`
    if (r < need && !seen.has(key)) {
      seen.add(key)
      contrast.push({ el: label(el), ratio: Math.round(r * 100) / 100, need, size })
    }
    if (size < 12) tiny.push({ el: label(el), size })
    if (cs.textTransform === 'uppercase' && own.split(/\s+/).length > 3) caps.push(label(el))
  }

  const mobile = innerWidth < 768
  // D1 / M2, I5: interactive targets and their accessible names. On mobile, under 44 px is listed
  // too (main actions should reach it), under 24 px is a failure everywhere.
  const small = []
  const under44 = []
  const unnamed = []
  for (const el of document.querySelectorAll('a[href], button, input, select, textarea, [role="tab"], [role="button"], [tabindex]:not([tabindex="-1"])')) {
    if (!visible(el)) continue
    const r = el.getBoundingClientRect()
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li, td')
    if (!inline && (r.width < 24 || r.height < 24)) small.push({ el: label(el), w: Math.round(r.width), h: Math.round(r.height) })
    else if (mobile && !inline && (r.width < 44 || r.height < 44)) under44.push({ el: label(el), w: Math.round(r.width), h: Math.round(r.height) })
    const name = (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || (el.labels && el.labels[0]?.textContent) || '').trim()
    if (!name) unnamed.push(label(el) + ' ' + el.outerHTML.slice(0, 80))
  }

  // A2: headings outline.
  const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(visible).map((h) => `${h.tagName} ${h.textContent.trim().slice(0, 50)}`)
  const jumps = []
  let prev = 0
  for (const h of headings) {
    const lvl = Number(h[1])
    if (prev && lvl > prev + 1) jumps.push(h)
    prev = lvl
  }

  // M6: fields under 16 px make iOS zoom in on focus.
  const zoomingFields = mobile
    ? [...document.querySelectorAll('input, select, textarea')].filter((e) => visible(e) && !['checkbox', 'radio', 'range', 'color'].includes(e.type) && parseFloat(getComputedStyle(e).fontSize) < 16).map(label)
    : []
  // M5: share of the screen taken by fixed or sticky bars.
  const bars = [...document.querySelectorAll('body *')].filter((e) => ['fixed', 'sticky'].includes(getComputedStyle(e).position) && visible(e))
  const barHeight = bars.filter((e) => !bars.some((o) => o !== e && o.contains(e))).reduce((a, e) => a + Math.min(e.getBoundingClientRect().height, innerHeight), 0)
  // M8: information only reachable by hovering (a title on something that is not focusable).
  const hoverOnly = [...document.querySelectorAll('[title]')].filter((e) => visible(e) && !e.matches('a, button, input, select, [tabindex]') && !e.closest('a, button, [tabindex]')).map((e) => label(e) + ' → ' + e.title.slice(0, 40))

  return {
    url: location.pathname + location.search,
    title: document.title, // A1
    lang: document.documentElement.lang, // G3
    h1: headings.filter((h) => h.startsWith('H1')).length, // A2
    headings,
    headingJumps: jumps,
    horizontalScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth, // K1
    landmarks: ['header', 'nav', 'main', 'footer'].filter((t) => document.querySelector(t)),
    contrast: contrast.slice(0, 40), // B1
    tinyText: tiny.slice(0, 20), // B3
    longUppercase: caps.slice(0, 20), // B5
    smallTargets: small.slice(0, 40), // D1
    unnamedControls: unnamed.slice(0, 20), // I5
    ...(mobile
      ? {
          under44: under44.slice(0, 40), // M2
          zoomingFields, // M6
          barsShare: Math.round((barHeight / innerHeight) * 100) + ' %', // M5
          hoverOnly: hoverOnly.slice(0, 20), // M8
        }
      : {}),
  }
})()
