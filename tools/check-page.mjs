// node tools/check-page.mjs URL OUT_DIR [wide|phone] [port]: opens the page in a headless Chromium on the real GPU, uses every
// button and the pointer, saves pictures and fails on any error. CHROME says which browser.
import { spawn } from 'node:child_process'
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const [, , url, out, mode = 'wide', port = '9471'] = process.argv, phone = mode === 'phone'
const [W, H] = phone ? [390, 844] : [1440, 900], wait = ms => new Promise(r => setTimeout(r, ms))
const profile = mkdtempSync(join(tmpdir(), 'bgpu-demo-'))
const browser = spawn(process.env.CHROME ?? 'chromium', ['--headless=new', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
let code = 1
const limit = setTimeout(() => { console.log('took too long'); browser.kill(); process.exit(1) }, 55000)
try {
  let page
  for (let i = 0; i < 50 && !page; i++) { await wait(200); page = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(x => x.type === 'page')).catch(() => 0) }
  const socket = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(), errors = []
  await new Promise(r => socket.onopen = r)
  let id = 0
  socket.onmessage = m => {
    const d = JSON.parse(m.data), p = d.params
    if (d.id) waiting.get(d.id)?.(d.result)
    else if (d.method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text)
    else if (d.method === 'Log.entryAdded' && p.entry.level !== 'info') errors.push(p.entry.text)
    else if (d.method === 'Runtime.consoleAPICalled' && /error|warning/.test(p.type)) errors.push(p.args.map(a => a.value ?? a.description).join(' '))
  }
  const call = (method, params = {}) => new Promise(r => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params })) })
  const ask = async e => (await call('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }))?.result?.value
  const picture = async name => writeFileSync(join(out, `${mode}-${name}.png`), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const click = key => ask(`document.querySelector('[data-key="${key}"]').click()`)
  const mouse = (type, x, y, down) => call('Input.dispatchMouseEvent', { type, x, y, button: down || type !== 'mouseMoved' ? 'left' : 'none', buttons: down ? 1 : 0, clickCount: 1 })
  const state = async label => console.log(mode, label.padEnd(10), await ask(`[document.querySelector('#fps').textContent + ' fps', document.querySelector('#gpu').textContent, (c => c ? c.width + 'x' + c.height : 'no canvas')(document.querySelector('canvas')), document.querySelector('#message').hidden ? '' : document.querySelector('#message').textContent].join(' | ')`))
  for (const d of ['Runtime', 'Log', 'Page']) await call(d + '.enable')
  await call('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: phone ? 2 : 1, mobile: phone })
  await call('Page.navigate', { url }); await wait(4500)
  await state('start'); await picture('galaxy')
  for (const [key, name] of [['s', 'ball'], ['d', 'knot'], ['f', 'sea'], ['g', 'dna']]) { await click(key); await wait(2300); await picture(name) }
  await state('262k')
  await click('v'); await wait(2600); await state('1 million'); await click('x'); await click('s')
  await wait(900)
  for (let i = 0; i < 30; i++) { await mouse('mouseMoved', W * (.35 + .3 * i / 30), H * .42); await wait(16) }
  await picture('pushed')
  await click('2'); await wait(6500); await state('growth'); await picture('growth')
  await click('3'); await wait(1800)
  for (let i = 0; i < 20; i++) { await mouse('mouseMoved', W * (.4 + .2 * i / 20), H * .35); await wait(16) }
  await wait(1200); await state('metal'); await picture('metal')
  await click(' '); await wait(300)
  const still = () => ask(`document.querySelector('#pause').textContent`)
  console.log(mode, 'pause button says', await still()); await click(' ')
  await call('Emulation.setDeviceMetricsOverride', { width: W - 60, height: H - 100, deviceScaleFactor: phone ? 2 : 1, mobile: phone }); await wait(700); await state('resized')
  await click('r'); await click('1'); await wait(500)
  await ask(`document.querySelector('#hide').click()`); await wait(1500)
  if (!await ask(`document.querySelector('#panel').hidden`)) errors.push('Hide controls did not hide them')
  await picture('hidden'); await ask(`document.querySelector('#more').click()`)
  const fits = await ask(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('#panel').getBoundingClientRect().right <= innerWidth`)
  const alive = await ask(`!!document.querySelector('canvas') && document.querySelector('#message').hidden`)
  console.log(mode, 'fits', fits, 'running', alive, 'errors', JSON.stringify([...new Set(errors)].slice(0, 5)))
  code = fits && alive && !errors.length ? 0 : 1
} finally { clearTimeout(limit); browser.kill(); await wait(400); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }) }
process.exit(code)
