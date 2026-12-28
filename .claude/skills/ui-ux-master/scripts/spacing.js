// Draw the padding, gaps and margins a page actually uses. Blue sits on --spacing-scale. Coral falls between steps.
function spacingView(doc = document, show = true) {
  doc.querySelector('[data-spacing-view]')?.remove()
  if (!show) return []
  const view = doc.defaultView
  const root = doc.documentElement
  const steps = view.getComputedStyle(root).getPropertyValue('--spacing-scale').trim().split(/\s+/).map(Number)
  const still = view.matchMedia('(prefers-reduced-motion: reduce)').matches
  const layer = doc.createElement('div')
  layer.dataset.spacingView = ''
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'position:absolute;top:0;left:0;z-index:2147483647;pointer-events:none'
  const sizes = []
  function mark(x, y, width, height, size) {
    if (size < 4 || size > 160 || width < 1 || height < 1) return
    const ink = steps.includes(Math.round(size * 100) / 100) ? '47, 84, 255' : '240, 70, 44'
    const box = doc.createElement('span')
    box.style.cssText = `position:absolute;box-sizing:border-box;left:${x + view.scrollX}px;top:${y + view.scrollY}px;
      width:${width}px;height:${height}px;background:rgba(${ink}, .2);display:grid;place-items:center`
    if (Math.min(width, height) >= 12 && Math.max(width, height) >= 20) {
      const label = doc.createElement('b')
      label.textContent = Math.round(size)
      label.style.cssText = `font:700 10px/12px ui-monospace, monospace;letter-spacing:0;color:#fff;background:rgb(${ink});
        padding:0 3px;border-radius:3px`
      box.append(label)
    }
    if (!still)
      box.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], {
        duration: 220,
        delay: Math.min(sizes.length * 5, 600),
        fill: 'backwards',
        easing: 'cubic-bezier(.2, .8, .2, 1)',
      })
    sizes.push(size)
    layer.append(box)
  }
  for (const node of doc.body.querySelectorAll('*')) {
    if (node.ownerSVGElement || !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const style = view.getComputedStyle(node)
    const r = node.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || style.display === 'inline') continue
    const px = (name) => parseFloat(style[name]) || 0
    const [top, right, bottom, left] = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map(px)
    mark(r.left, r.top, r.width, top, top)
    mark(r.left, r.bottom - bottom, r.width, bottom, bottom)
    mark(r.left, r.top + top, left, r.height - top - bottom, left)
    mark(r.right - right, r.top + top, right, r.height - top - bottom, right)
    // An automatic margin is leftover room, not a chosen gap.
    const margin = (name) => (String(node.computedStyleMap?.().get(name)) === 'auto' ? 0 : parseFloat(style.getPropertyValue(name)) || 0)
    const [above, below] = ['margin-top', 'margin-bottom'].map(margin)
    mark(r.left, r.top - above, r.width, above, above)
    mark(r.left, r.bottom, r.width, below, below)
    if (!/flex|grid/.test(style.display)) continue
    const items = [...node.children].map((child) => child.getBoundingClientRect()).filter((b) => b.width && b.height)
    for (const [i, b] of items.slice(1).entries()) {
      const a = items[i]
      const across = px('columnGap')
      const down = px('rowGap')
      if (Math.abs(b.left - a.right - across) < 1)
        mark(a.right, Math.min(a.top, b.top), across, Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top), across)
      else if (Math.abs(b.top - a.bottom - down) < 1) mark(r.left, a.bottom, r.width, down, down)
    }
  }
  root.append(layer)
  return sizes
}
