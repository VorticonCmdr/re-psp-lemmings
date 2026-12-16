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
      await page.getByLabel('Isolate part').selectOption({ index: 1 })
      await click('button[title="Next frame"]')
      await page.waitForSelector('.clipTools button[title="Play"]')
    }
    await close()
  }
  await nav('Finds')
  await page.reload({ waitUntil: 'networkidle' })
  assert.equal(
    await page
      .locator('nav .current')
      .innerText()
      .then((s) => s.includes('Finds')),
    true,
  )
  const choose = (label) => page.getByLabel('All findings').selectOption({ label })
  await choose('Embedded graphics')
  await click('.open')
  for (const channel of ['rgb', 'alpha', 'image']) {
    await page.getByLabel('Image channels').selectOption(channel)
    await page.waitForSelector('.regions canvas')
  }
  await page.locator('.characters button').nth(3).click()
  assert.match(await page.locator('.regions p').innerText(), /32 × 18/)
  await close()
  await choose('Unlisted terrain')
  await click('.open')
  await click('button:has-text("Open matching level")')
  assert.match(await page.locator('.detailHeading small').innerText(), /16/)
  await close()
  await choose('Scene tracks')
  await click('.open')
  await page.waitForSelector('.timeline circle')
  await page.locator('.timeline select').selectOption({ index: 1 })
  await close()
  await choose('Font pages')
  await click('.open')
  await page.locator('.characters button').nth(1).click()
  assert.match(await page.locator('.regions p').innerText(), /Glyph 2 /)
  await close()
  if (await page.locator('option[value="Game Sharing"]').count()) {
    await choose('Game Sharing')
    await click('button[aria-label="Inspect Game Sharing · English"]')
    await page.getByText("Mary Poppins' land", { exact: false }).first().waitFor()
    await close()
  }
  await nav('Data')
  await click('button[aria-label="Inspect MainGame.bdl"]')
  await click('summary:has-text("Object index")')
  await page.locator('.record select').first().selectOption('XSpriteSetDescriptor')
  await page.locator('.record select').last().selectOption('706')
  await page.locator('.links button').last().click()
  await page.waitForFunction(() => document.querySelector('.record pre')?.innerText.includes('43 54 4e 52'))
  assert.equal(await page.locator('.record select').last().inputValue(), '903')
  await page.locator('.record select').last().selectOption('1355')
  await page.locator('.links button').first().click()
  await page.locator('.links button').first().click()
  await click('.record button:has-text("Open decoded asset")')
  assert.match(await page.locator('dialog h2').innerText(), /Demo Splash/)
  await close()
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
