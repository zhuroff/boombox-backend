import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const STATE_TTL_MS = 10 * 60 * 1000
const ALLOWED_HOSTS = new Set(['api.pcloud.com', 'eapi.pcloud.com'])

const stateSecret = () => String(process.env['JWT_SECRET_TOKEN'] ?? '')

const sign = (payload: string) => createHmac('sha256', stateSecret()).update(payload).digest('base64url')

export const createPcloudNonce = () => randomBytes(16).toString('hex')

export const createPcloudState = (nonce: string) => {
  const payload = Buffer.from(JSON.stringify({ nonce, exp: Date.now() + STATE_TTL_MS }), 'utf8').toString('base64url')
  return `${payload}.${sign(payload)}`
}

export const readPcloudState = (state: string | undefined) => {
  if (!state || !state.includes('.')) {
    throw new Error('pCloud OAuth state is invalid')
  }

  const separator = state.indexOf('.')
  const payload = state.slice(0, separator)
  const signature = state.slice(separator + 1)
  const expected = sign(payload)
  const actual = Buffer.from(signature)
  const valid = Buffer.from(expected)

  if (actual.length !== valid.length || !timingSafeEqual(actual, valid)) {
    throw new Error('pCloud OAuth state is invalid')
  }

  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { nonce?: unknown; exp?: unknown }
  if (typeof data.nonce !== 'string' || typeof data.exp !== 'number' || data.exp < Date.now()) {
    throw new Error('pCloud OAuth state is expired')
  }

  return data.nonce
}

export const pcloudHostname = (value: string | undefined) => {
  const host = value
    ?.replace(/^https?:\/\//, '')
    .split('/')[0]
    ?.toLowerCase()

  if (!host || !ALLOWED_HOSTS.has(host)) {
    throw new Error('pCloud hostname is missing')
  }

  return host
}
