// The page around the demo: it makes the canvas, gives it to the Blood program, and turns buttons into the keys the program knows.
import { Host } from './bgpu.js'
import { windows } from './web.js'

const $ = s => document.querySelector(s), stage = $('#stage'), message = $('#message'), panel = $('#panel')
const HINTS = {
  1: 'Move across the particles to push them. Hold to stir.',
  2: 'Move to plant. Hold to wipe clean.',
  3: 'One drop follows you. Hold to make it bigger.',
}
// Enough to look sharp without asking a small GPU for more than it can do.
const MOST_PIXELS = 1920 * 1080
let canvas, scale = 1, resize = () => {}

function size() {
  const w = innerWidth * devicePixelRatio, h = innerHeight * devicePixelRatio
  const fit = Math.min(1, Math.sqrt(MOST_PIXELS / (w * h))) * scale
  return [Math.max(Math.round(w * fit), 16), Math.max(Math.round(h * fit), 16)]
}

function show(key) {
  const button = panel.querySelector(`[data-key="${CSS.escape(key)}"]`), group = button?.closest('[data-group]')
  if (!button) return
  if (button.id === 'pause') button.textContent = button.textContent === 'Pause' ? 'Resume' : 'Pause'
  if (!group) return
  // A lighter choice gets the full resolution back.
  if (scale < 1) { scale = 1; resize() }
  for (const b of group.children) b.setAttribute('aria-pressed', b === button)
  if (group.dataset.group === 'scene') {
    for (const e of panel.querySelectorAll('[data-only]')) e.hidden = e.dataset.only !== key
    $('#hint').textContent = HINTS[key]
  }
}
const press = key => canvas?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))

// Escape would end the program, which only makes sense in a window of its own.
stage.addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); else if (!e.repeat) show(e.key.toLowerCase()) }, true)
panel.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.dataset.key) press(b.dataset.key) })
const controls = on => { panel.hidden = !on; $('#more').hidden = on; $(on ? '#hide' : '#more').focus() }
$('#hide').onclick = () => controls(false)
$('#more').onclick = () => controls(true)
// The canvas shows that it has the keyboard only to someone who uses one to get around.
addEventListener('keydown', e => { if (e.key === 'Tab') document.body.classList.add('keys') })
addEventListener('pointerdown', () => document.body.classList.remove('keys'))
addEventListener('keydown', e => {
  if (e.target === canvas || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !/^[a-z0-9]$/i.test(e.key)) return
  press(e.key)
})

async function start() {
  if (!navigator.gpu) throw Error('This browser has no WebGPU. Open this page in a current Chrome or Edge.')
  if (!WebAssembly.Suspending || !WebAssembly.promising) throw Error('This browser cannot pause WebAssembly (JSPI). Open this page in a current Chrome or Edge.')
  if (!await navigator.gpu.requestAdapter()) throw Error('This browser has WebGPU switched off for your graphics card. On Linux, start the demo with scripts/open-browser.sh.')
  const host = new Host(), own = windows(host, stage), reasons = []
  let frames = 0, since = 0, slow = 0, started = false
  resize = () => own.bgpu_window_resize(Number(canvas.dataset.rawHandle), ...size())
  const env = { ...host.imports(), ...own,
    demo_now: () => performance.now(),
    demo_tell: (kind, at, n) => { const line = host.text(at, n); if (kind === 0) $('#gpu').textContent = line; else reasons.push(line) },
    bgpu_window_open: (...a) => {
      const id = own.bgpu_window_open(...a)
      canvas = stage.querySelector('canvas')
      canvas.addEventListener('pointercancel', () => canvas.dispatchEvent(new PointerEvent('pointerup', { button: 0 })))
      return id
    },
    bgpu_web_next_frame: new WebAssembly.Suspending(async () => {
      const now = await new Promise(requestAnimationFrame)
      if (!started) { started = true; panel.hidden = false; message.hidden = true; since = now; frames = 0; addEventListener('resize', () => resize()) }
      frames++
      const passed = now - since
      if (passed < 1000) return
      const rate = frames * 1000 / passed
      $('#fps').textContent = Math.round(rate)
      since = now; frames = 0
      // A long gap is a tab that was hidden, not a slow GPU.
      slow = rate < 40 && passed < 1500 ? slow + 1 : 0
      if (slow >= 2 && scale > 0.5) { scale = Math.max(scale * 0.8, 0.5); slow = 0; resize() }
    }) }
  const { instance } = await WebAssembly.instantiateStreaming(fetch('demo.wasm'), { env })
  host.program = instance.exports
  instance.exports.__wasm_call_ctors?.()
  show('1')
  // Someone who asked for less motion gets a still picture, once there is one.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(() => press(' '), 3000)
  const gave = await WebAssembly.promising(instance.exports.demo_run)(...size())
  throw Error(gave === 0 ? 'The demo ended. Reload the page to start again.' : 'The GPU could not start. ' + reasons.join(' '))
}

start().catch(e => {
  canvas?.remove()
  panel.hidden = $('#more').hidden = true
  message.hidden = false
  message.textContent = e.message
})
