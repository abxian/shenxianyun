import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { readSubscriptionBody } from '../src/services/subscription-body.ts'
const config = (name) =>
  JSON.parse(
    readFileSync(
      new URL('../src-tauri/' + name + '.json', import.meta.url),
      'utf8',
    ),
  )
test('both fixed runtime Windows builds use the product key and only fixed manifests', () => {
  const regular = config('tauri.conf').plugins.updater
  for (const arch of ['x64', 'arm64']) {
    const bundle = config('webview2.' + arch)
    const fixed = bundle.plugins.updater
    assert.equal(bundle.bundle.windows.webviewInstallMode.type, 'fixedRuntime')
    assert.equal(fixed.pubkey, regular.pubkey)
    assert.equal(fixed.endpoints.length, 4)
    assert.ok(
      fixed.endpoints.every(
        (url) =>
          url.startsWith('https://') &&
          url.includes('update-fixed-webview2') &&
          !url.includes('clash-verge-rev'),
      ),
    )
    assert.ok(regular.endpoints.every((url) => !url.includes('fixed-webview2')))
  }
})
test('bounded decoded text handles split Unicode and an oversized chunked body', async () => {
  const bytes = new TextEncoder().encode('神仙云')
  const stream = () =>
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(bytes.slice(0, 2))
          c.enqueue(bytes.slice(2))
          c.close()
        },
      }),
    )
  assert.equal(await readSubscriptionBody(stream(), 9), '神仙云')
  await assert.rejects(readSubscriptionBody(stream(), 8), /订阅数据过大/)
})
