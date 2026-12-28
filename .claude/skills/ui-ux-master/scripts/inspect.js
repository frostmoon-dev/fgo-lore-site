;(async () => {
  await document.fonts.ready
  const root = document.documentElement
  const findings = []
  const rails = new Map()
  const controls = []
  const manual = new Set()
  function luminance(color) {
    const rgb = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/)
    if (!rgb) return null
    return rgb.slice(1).reduce((sum, channel, i) => {
      const v = Number(channel) / 255
      return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    }, 0)
  }
  function backdrop(node) {
    for (let ancestor = node; ancestor; ancestor = ancestor.parentElement) {
      const s = getComputedStyle(ancestor)
      if (s.backgroundImage !== 'none' || s.opacity !== '1' || s.mixBlendMode !== 'normal') return null
      if (s.backgroundColor !== 'rgba(0, 0, 0, 0)') return luminance(s.backgroundColor)
    }
    return 1
  }
  function pinned(node) {
    for (let ancestor = node; ancestor; ancestor = ancestor.parentElement)
      if (['fixed', 'sticky'].includes(getComputedStyle(ancestor).position)) return true
    return false
  }
  function scrollsClear(node, rect, bar) {
    let view = node.parentElement
    while (
      view !== document.body &&
      !(['auto', 'scroll'].includes(getComputedStyle(view).overflowY) && view.scrollHeight > view.clientHeight)
    )
      view = view.parentElement
    if (view === document.body) view = document.scrollingElement
    const left = view.scrollHeight - view.clientHeight - view.scrollTop
    const above = rect.height <= bar.top + 1 && rect.bottom - left <= bar.top + 1
    const below = bar.bottom + rect.height <= innerHeight + 1 && rect.top + view.scrollTop >= bar.bottom - 1
    return above || below
  }
  // Authored lengths, read from CSS rules. Tokens resolve on :root. Fluid functions and em stay out.
  const authored = { spacing: {}, type: {} }
  const steps = {}
  for (const kind in authored) {
    const list = getComputedStyle(root).getPropertyValue(`--${kind}-scale`).trim()
    if (list) steps[kind] = list.split(/\s+/).map(Number)
  }
  function readLengths(style, selector) {
    for (const [, property, raw] of style.cssText.matchAll(
      /(?:^|;)\s*((?:margin|padding|gap|row-gap|column-gap|font-size|font)(?:-(?:block|inline|top|right|bottom|left|start|end))*):\s*([^;]+)/g,
    )) {
      const kind = property.startsWith('font') ? 'type' : 'spacing'
      let value = raw
      for (let depth = 0; depth < 4; depth++)
        value = value.replace(/var\((--[\w-]+)[^()]*\)/g, (_, token) =>
          getComputedStyle(root).getPropertyValue(token),
        )
      while (/[\w-]*\([^()]*\)/.test(value)) value = value.replace(/[\w-]*\([^()]*\)/g, '')
      let lengths = [...value.matchAll(/(\d*\.?\d+)(px|rem)\b/g)]
      if (property === 'font') lengths = lengths.slice(0, 1)
      for (const [, amount, unit] of lengths) {
        const px = +(amount * (unit === 'rem' ? 16 : 1)).toFixed(2)
        if (px <= 1) continue
        authored[kind][px] = (authored[kind][px] || 0) + 1
        if (steps[kind] && !steps[kind].includes(px))
          findings.push({ issue: `off-scale ${kind}`, selector, declaration: `${property}: ${raw.trim()}`, px })
      }
    }
  }
  function readRules(rules, context) {
    for (const rule of rules) {
      const selector = rule.selectorText || context
      if (rule.style && !(rule instanceof CSSFontFaceRule)) readLengths(rule.style, selector)
      if (rule.cssRules) readRules(rule.cssRules, selector)
    }
  }
  for (const sheet of document.styleSheets) {
    try {
      readRules(sheet.cssRules, '')
    } catch {
      manual.add('Serve linked stylesheets from the same origin to check their spacing')
    }
  }
  for (const node of document.querySelectorAll('[style]')) readLengths(node.style, node.localName + '[style]')
  const width = root.clientWidth
  if (root.scrollWidth > width + 1)
    findings.push({ issue: 'page overflow', pixels: root.scrollWidth - width })
  for (const [index, node] of Array.from(document.querySelectorAll('body *')).entries()) {
    const rect = node.getBoundingClientRect()
    const style = getComputedStyle(node)
    if (!rect.width || !rect.height || style.visibility !== 'visible') continue
    if (style.clipPath === 'inset(50%)') continue
    const flag = (issue, detail = {}) =>
      findings.push({
        issue,
        ...detail,
        index,
        tag: node.localName,
        box: [rect.x, rect.y, rect.width, rect.height].map((n) => Math.round(n * 10) / 10),
      })
    const control = node.matches(
      'a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button]',
    )
    // A press on its label works a radio button or a checkbox too.
    const parts = node.matches('[type=radio],[type=checkbox]') ? [node, ...node.labels] : [node]
    const fits = (part) => Math.min(part.getBoundingClientRect().width, part.getBoundingClientRect().height) >= 44
    if (control && !parts.some(fits)) flag('small target')
    if (control && (rect.left < -1 || rect.right > width + 1)) {
      let scroller = node.parentElement
      while (
        scroller &&
        scroller !== document.body &&
        !(
          ['auto', 'scroll'].includes(getComputedStyle(scroller).overflowX) &&
          scroller.scrollWidth > scroller.clientWidth
        )
      )
        scroller = scroller.parentElement
      if (scroller && scroller !== document.body)
        manual.add('Check reachability in horizontal scroll regions')
      else flag('control outside viewport')
    }
    if (control) {
      if (node.hasAttribute('data-boundary') && !node.matches(':disabled')) {
        const edge = luminance(
          parseFloat(style.borderTopWidth) ? style.borderTopColor : style.backgroundColor,
        )
        const outside = backdrop(node.parentElement)
        if (edge === null || outside === null) manual.add('Inspect control edge against artwork')
        else {
          const ratio = (Math.max(edge, outside) + 0.05) / (Math.min(edge, outside) + 0.05)
          if (ratio < 3) flag('low boundary contrast', { ratio: +ratio.toFixed(2), min: 3 })
        }
      }
      const held = pinned(node)
      for (const other of controls) {
        if (other.node.contains(node)) continue
        const x = Math.min(other.rect.right, rect.right) - Math.max(other.rect.left, rect.left)
        const y = Math.min(other.rect.bottom, rect.bottom) - Math.max(other.rect.top, rect.top)
        if (x <= 1 || y <= 1) continue
        const [bar, item] = held ? [rect, other] : [other.rect, { node, rect }]
        if (held !== other.held && scrollsClear(item.node, item.rect, bar))
          manual.add('Scroll controls clear of the fixed bar')
        else flag('overlapping controls', { other: other.index })
      }
      controls.push({ node, rect, index, held })
      if (node === document.activeElement && style.outlineStyle === 'none' && style.boxShadow === 'none')
        manual.add('Inspect focus indicator')
    }
    if (
      node instanceof HTMLElement &&
      !node.matches('textarea,input,select') &&
      Array.from(node.childNodes).some((child) => child.nodeType === 3 && child.textContent.trim())
    ) {
      const clips = (value) => ['hidden', 'clip'].includes(value)
      const ink = luminance(style.color)
      const paper = node.closest('[data-over-art]') ? null : backdrop(node)
      if (ink === null || paper === null) manual.add('Mark text over artwork with data-over-art so audit.py can measure it')
      else if (!node.matches(':disabled')) {
        const size = parseFloat(style.fontSize)
        const min = size >= 24 || (size >= 18.67 && Number(style.fontWeight) >= 700) ? 3 : 4.5
        const ratio = (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05)
        if (ratio < min) flag('low contrast', { ratio: +ratio.toFixed(2), min })
      }
      for (
        let parent = node.parentElement;
        parent && parent !== document.body;
        parent = parent.parentElement
      ) {
        const s = getComputedStyle(parent)
        if (!clips(s.overflowX) && !clips(s.overflowY)) continue
        const bounds = parent.getBoundingClientRect()
        if (
          (clips(s.overflowX) && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)) ||
          (clips(s.overflowY) && (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1))
        ) {
          flag('ancestor clips text box')
          break
        }
      }
      if (
        (clips(style.overflowX) && node.scrollWidth > node.clientWidth + 1) ||
        (clips(style.overflowY) && node.scrollHeight > node.clientHeight + 1)
      )
        flag('clipped text')
    }
    if (node.matches('img') && node.complete && !node.naturalWidth) flag('broken image')
    if (node.matches('svg,canvas,video')) manual.add('Inspect artwork and text over media')
    for (const attr of ['data-rail', 'data-rail-end', 'data-baseline']) {
      if (!node.hasAttribute(attr)) continue
      const rail = attr + ':' + node.getAttribute(attr)
      let value = attr === 'data-rail' ? rect.left : rect.right
      if (attr === 'data-baseline') {
        const metrics = document.createElement('canvas').getContext('2d')
        metrics.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
        const m = metrics.measureText('Hg')
        const line = parseFloat(style.lineHeight) || rect.height
        value =
          rect.top +
          parseFloat(style.paddingTop) +
          parseFloat(style.borderTopWidth) +
          (line + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2
        if (!Number.isFinite(value)) {
          manual.add('Check text baselines')
          continue
        }
      }
      if (!rails.has(rail)) rails.set(rail, value)
      if (Math.abs(value - rails.get(rail)) > 0.5)
        flag('misaligned rail', { rail, offset: value - rails.get(rail) })
    }
    if (node.hasAttribute('data-gap')) {
      const children = [...node.children]
        .map((c) => c.getBoundingClientRect())
        .filter((r) => r.width && r.height)
      const vertical = style.flexDirection.startsWith('column')
      const gaps = children
        .slice(1)
        .map((r, i) => (vertical ? r.top - children[i].bottom : r.left - children[i].right))
      if (gaps.length > 1 && Math.max(...gaps) - Math.min(...gaps) > 1) flag('uneven spacing', { gaps })
    }
  }
  return { width, height: root.clientHeight, scale: devicePixelRatio, authored, findings, manual: [...manual] }
})()
