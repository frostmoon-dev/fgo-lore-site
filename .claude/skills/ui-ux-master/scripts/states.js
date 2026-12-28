// Tries every choice on the page and finds type that changes with it.
// Operates radios, tabs, switches, checkboxes, pressed buttons and sliders. Never a plain button or a link.
// Allow a deliberate change, such as a type specimen, with data-live-type.
function pageStates() {
  const CONTROLS = 'input[type=radio],input[type=checkbox],input[type=range],[role=radio],[role=tab],[role=switch],[aria-pressed]'
  const shown = (el) => el.checkVisibility({ visibilityProperty: true })
  const controls = [...document.querySelectorAll(CONTROLS)].filter((el) => !el.matches(':disabled,[aria-disabled=true]') && (shown(el) || el.labels?.length))
  const group = (el) => el.closest('[role=radiogroup],[role=tablist],fieldset') || (el.labels?.[0] || el).parentElement
  const name = (el) => (el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.innerText || el.id || el.type).trim().replace(/\s+/g, ' ').slice(0, 40)
  const states = controls.flatMap((el) => (el.type === 'range' ? [el.min || 0, el.max || 100].map((value) => ({ el, value })) : [{ el }]))

  function enlarged(el) {
    let scale = 1
    for (let up = el; up; up = up.parentElement) {
      const style = getComputedStyle(up), m = style.transform === 'none' ? null : new DOMMatrixReadOnly(style.transform)
      if (m) scale *= Math.hypot(m.a, m.b)
      if (style.scale !== 'none') scale *= parseFloat(style.scale)
    }
    return scale
  }
  function read() {
    const types = new Map(), count = {}
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const words = walker.currentNode.data.trim(), el = walker.currentNode.parentElement
      if (!words || types.has(el) || el.matches('script,style,option') || el.closest('[data-live-type]') || !shown(el)) continue
      const style = getComputedStyle(el)
      const twin = el.localName + ' ' + words
      count[twin] = (count[twin] || 0) + 1
      types.set(el, { words, twin: twin + count[twin], type: {
        size: +(parseFloat(style.fontSize) * enlarged(el)).toFixed(1), weight: +style.fontWeight, stretch: style.fontStretch, axes: style.fontVariationSettings,
        tracking: +(parseFloat(style.letterSpacing) || 0).toFixed(2) } })
    }
    return types
  }
  const place = (el) => { const r = (el.labels?.[0] || el).getBoundingClientRect(); return [r.x + scrollX, r.y + scrollY] }
  async function settle() {
    const frame = () => new Promise(requestAnimationFrame), end = performance.now() + 1500
    await frame(); await frame()
    while (performance.now() < end && document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime < 1e5)) await frame()
  }
  async function enter(i) {
    if (!states[i].el.isConnected) return { state: name(states[i].el), findings: [] }  // an earlier choice replaced it
    const { el, value } = states[i], before = read(), spot = place(el), own = group(el), findings = []
    if (value === undefined) (el.labels?.[0] || el).click()
    else {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
      for (const kind of ['input', 'change']) el.dispatchEvent(new Event(kind, { bubbles: true }))
    }
    await settle()
    const state = value === undefined ? name(el) : `${name(el)} at ${value}`
    const after = read(), twins = new Map([...after.values()].map((text) => [text.twin, text]))
    for (const [node, old] of before) {
      const now = after.get(node) || (node.isConnected ? null : twins.get(old.twin))
      if (!now || own.contains(node)) continue
      const changed = Object.keys(old.type).filter((key) => old.type[key] !== now.type[key])
      if (changed.length)
        findings.push({ issue: 'type changes with a choice', state, tag: node.localName, text: now.words.slice(0, 40),
          change: Object.fromEntries(changed.map((key) => [key, [old.type[key], now.type[key]]])) })
    }
    const [x, y] = place(el)
    if (el.isConnected && shown(own) && Math.hypot(x - spot[0], y - spot[1]) > 1)
      findings.push({ issue: 'control moves when used', state, tag: el.localName, offset: [x - spot[0], y - spot[1]].map((n) => +n.toFixed(1)) })
    return { state, findings }
  }
  return { count: states.length, enter }
}
