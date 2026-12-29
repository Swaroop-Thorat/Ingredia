import { unstable_dev } from 'wrangler'
import assert from 'node:assert/strict'
import { deflateSync, crc32 } from 'node:zlib'

function int(n) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(n)
  return bytes
}

function chunk(type, payload) {
  const bytes = Buffer.concat([Buffer.from(type), payload])
  return Buffer.concat([int(payload.length), bytes, int(crc32(bytes))])
}

// 256 x 128 RGB PNG, left red and right blue.
const row = Buffer.concat([Buffer.of(0), Buffer.alloc(384, Buffer.of(255, 0, 0)), Buffer.alloc(384, Buffer.of(0, 0, 255))])
const data = Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  chunk('IHDR', Buffer.concat([int(256), int(128), Buffer.of(8, 2, 0, 0, 0)])),
  chunk('IDAT', deflateSync(Buffer.concat(Array(128).fill(row)))),
  chunk('IEND', Buffer.alloc(0)),
]).toString('base64')

const { GEMMA_API_KEY, GEMMA_MODEL } = process.argv[2] === 'mock'
  ? { GEMMA_API_KEY: 'mock', GEMMA_MODEL: 'gemma-4-26b-a4b-it' } : process.env
const worker = await unstable_dev('backend/test/gemma.worker.js', {
  config: 'backend/wrangler.jsonc', local: true, ip: '127.0.0.1', logLevel: 'none',
  vars: { GEMMA_API_KEY, GEMMA_MODEL, TEST_IMAGE: data, PROBE: process.argv[2] || 'generation' },
  experimental: { disableExperimentalWarning: true },
})
try {
  const result = await (await worker.fetch('/')).json()
  console.log(result)
  assert.equal(result.ok, true)
} finally {
  await worker.stop()
}
