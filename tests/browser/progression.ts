import { closeSharedBrowsers, launch, navigate } from '@stacksjs/testing/browser'
import { playUrl, signInCookie } from './session'
import { PROFILE_KEY } from '../../resources/game/progression'

const base = Bun.argv[2] ?? 'http://127.0.0.1:3450/'
const { cdp, close } = await launch({ viewport: { width: 1440, height: 960 } })
try {
  const cookie = await signInCookie(base)
  await cdp.send('Network.setCookie', { name: cookie.name, value: cookie.value, url: base, httpOnly: true })
  // A seeded device profile exercises a long offline absence without a real-day delay.
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.pathname === '/play' && !sessionStorage.getItem('progression-fixture')) {
    sessionStorage.setItem('progression-fixture', '1');
    localStorage.setItem(${JSON.stringify(PROFILE_KEY)}, JSON.stringify({ levels: { 'swordsman:attack': '1234567' }, lastSeen: Date.now() - 90061000 }));
  }` })
  if (!await navigate(cdp, playUrl(base, 'mod'))) throw new Error('The mod page did not settle')
  const check = async (label: string, expression: string, timeout = 5000): Promise<void> => {
    const deadline = performance.now() + timeout
    while (performance.now() < deadline) {
      if (await cdp.evaluate<boolean>(expression)) return
      await Bun.sleep(40)
    }
    throw new Error('Progression: ' + label)
  }
  const key = async (value: string): Promise<void> => {
    const code = 'Key' + value.toUpperCase()
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: value, code, windowsVirtualKeyCode: value.toUpperCase().charCodeAt(0) })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: value, code })
  }
  const click = async (selector: string): Promise<void> => {
    const point = await cdp.evaluate<{ x: number, y: number }>(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el || el.disabled) throw new Error('Missing enabled control: ' + ${JSON.stringify(selector)});
      el.scrollIntoView({block:'center'}); const r=el.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};
    })()`)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
  }
  const modal = `[...document.querySelectorAll('[role="dialog"]')].find(e => e.getBoundingClientRect().width > 0)`
  await check('offline report has day, hour, minute and second units', `(() => {const el=${modal};return !!el && /1 days, 1 hours, 1 minutes, \\d+ seconds/.test(el.textContent)})()`, 30000)
  await check('offline report pauses simulation', `document.querySelector('[aria-label="Pause or resume simulation"]').getAttribute('aria-pressed') === 'true'`)
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await check('escape cannot dismiss the offline report', `!!(${modal}) && (${modal}).textContent.includes('Welcome back!')`)
  await click('.progression-panel .primary-button')
  await check('manual dismissal closes report', `!(${modal})`)
  await check('offline reward appears in chat', `document.querySelector('.progress-chat').textContent.includes('Upgrade drop')`)
  await click('.map-controls .map-button:nth-child(4)')
  await key('u')
  await check('U opens upgrades and the first class contains ten upgrades', `!!(${modal}) && (${modal}).textContent.includes('Permanent upgrades') && (${modal}).querySelectorAll('.upgrade-card').length === 10`)
  await check('large level uses suffix', `(${modal}).textContent.includes('1.23M')`)
  await check('upgrades pause simulation', `document.querySelector('[aria-label="Pause or resume simulation"]').getAttribute('aria-pressed') === 'true'`)
  await key('u')
  await check('closing restores 2x', `!(${modal}) && [...document.querySelectorAll('.map-controls button')].some(e=>e.textContent.trim()==='2x' && e.getAttribute('aria-pressed')==='true')`)
  await key('a'); await check('A toggles autoplay', `document.querySelector('.progress-controls').textContent.includes('Auto (A): On')`)
  await key('c'); await check('C toggles friendly camera', `document.querySelector('.progress-controls').textContent.includes('Camera (C): On')`)
  console.log('Progression browser acceptance passed.')
} finally {
  await close()
  await closeSharedBrowsers()
}
