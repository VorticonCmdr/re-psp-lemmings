// Run against a live dev or preview server with npm run check -- http://localhost:5177/
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()])
  })
  const click = (sel) => page.locator(sel).first().click()
  const nav = (g) => page.locator('nav button').filter({ hasText: g }).click()
  const close = () => page.keyboard.press('Escape')
  const base = process.argv[2] || 'http://localhost:5173/'
  await page.goto(base, { waitUntil: 'networkidle' })
  for (const width of [320, 375, 430, 480, 620, 740, 860, 1024, 1130, 1280]) {
    await page.setViewportSize({ width, height: 850 })
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
  }
  await page.getByLabel('All difficulties').selectOption({ label: 'Mayhem' })
  await page.getByLabel('All themes').selectOption({ label: 'Earth' })
  await click('.save')
  await click('.saved')
  await click('.open')
  await click('[title="Zoom in"]')
  await click('button:has-text("Objects")')
  await page.waitForSelector('.pin')
  await close()
  await click('.saved')
  for (const section of ['Graphics', 'Models', 'Clips', 'Data', 'Files']) {
    await nav(section)
    await click('.open')
    if (section === 'Clips') {
      await click('button[title="Next frame"]')
      await page.waitForSelector('.clipTools button[title="Play"]')
    }
    await close()
  }
  for (const name of ['Music', 'Sounds']) {
    await nav(name)
    await click('button.play')
    await page.waitForFunction(() => document.querySelector('audio')?.currentTime > 0.05)
    console.log(name, await page.locator('audio').evaluate((a) => a.duration))
    await click('button[title="Close player"]')
  }
  await nav('Movies')
  await click('button[aria-label="Inspect Intro"]')
  await page.locator('video').evaluate((v) => v.play())
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.4)
  assert.ok(
    await page
      .locator('video')
      .evaluate((v) => v.webkitAudioDecodedByteCount > 0 && v.webkitVideoDecodedByteCount > 0),
  )
  await close()
  await page.locator('.search input').fill('Just dig!')
  await click('.open')
  assert.equal(await page.locator('dialog h2').innerText(), 'Just dig!')
  await close()
  assert.deepEqual(errors, [])
  console.log('Browser checks passed at', base)
} finally {
  await browser.close()
}
