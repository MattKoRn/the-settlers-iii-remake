import { closeSharedBrowsers, launch, navigate } from '@stacksjs/testing/browser'
import { playUrl, signInCookie } from './session'

const base = Bun.argv[2] ?? 'http://127.0.0.1:3450/'
const { cdp, close } = await launch({ viewport: { width: 1280, height: 800 } })
try {
  const cookie = await signInCookie(base)
  await cdp.send('Network.setCookie', { name: cookie.name, value: cookie.value, url: base, httpOnly: true })
  if (!await navigate(cdp, playUrl(base, 'mod'))) throw new Error('Mod page did not settle')
  const check = async (label: string, expression: string): Promise<void> => {
    const deadline = performance.now() + 30000
    while (performance.now() < deadline) {
      if (await cdp.evaluate<boolean>(expression)) return
      await Bun.sleep(50)
    }
    throw new Error('xBRZ: ' + label)
  }
  const button = "document.querySelector('#xbrz-toggle')"
  const output = "document.querySelector('[data-xbrz-output]')"
  await check('game ready', `!!(${button}) && !(${button}).disabled`)
  const supported = await cdp.evaluate<boolean>("!!document.createElement('canvas').getContext('webgl2')")
  if (supported) {
    await check('default filter draws a 2x, non-interactive map', `(() => {const src=document.querySelector('.island-map'), dst=${output}; return !!dst && dst.width===2*src.width && dst.height===2*src.height && dst.style.visibility==='visible' && dst.style.pointerEvents==='none' && (${button}).getAttribute('aria-pressed')==='true'})()`)
    await cdp.evaluate(`${button}.click()`)
    await check('original pixels restored', `!(${output}) && (${button}).getAttribute('aria-pressed')==='false'`)
    await cdp.evaluate(`${button}.click()`)
    await check('filter re-enabled', `!!(${output}) && (${output}).style.visibility==='visible'`)
  }
  else await check('unsupported GPU retains original canvas', `!(${output}) && (${button}).getAttribute('aria-pressed')==='false'`)
  console.log('xBRZ browser acceptance passed.')
}
finally {
  await close()
  await closeSharedBrowsers()
}
