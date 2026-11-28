import { Request, Response } from 'express'
import PCloudApi from '../clouds/cloud.pcloud'
import { createPcloudNonce, createPcloudState, readPcloudState } from '../utils/pcloudOauth'

const NONCE_COOKIE = 'pcloudOauthNonce'

const clientUrl = () =>
  process.env['NODE_ENV'] === 'development' ? process.env['CLIENT_URL_DEV'] : process.env['CLIENT_URL_PROD']

export default class CloudController {
  constructor(private readonly pcloud: PCloudApi) {}

  authorize = (_req: Request, res: Response) => {
    try {
      const nonce = createPcloudNonce()
      res.cookie(NONCE_COOKIE, nonce, {
        maxAge: 10 * 60 * 1000,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env['NODE_ENV'] === 'production',
        path: '/'
      })
      res.status(200).json({ url: this.pcloud.authorizeUrl(createPcloudState(nonce)) })
    } catch (error) {
      console.error(error)
      const message = error instanceof Error ? error.message : 'pCloud OAuth failed'
      res.status(503).json({ errMessage: message })
    }
  }

  callback = async (req: Request, res: Response) => {
    const done = clientUrl()
    const back = (status: 'ok' | 'error') => {
      if (!done) {
        const text = status === 'ok' ? 'pCloud connected' : 'pCloud OAuth failed'
        res.status(status === 'ok' ? 200 : 400).type('text/plain').send(text)
        return
      }

      const url = new URL('/oauth/pcloud/done', done)
      url.searchParams.set('status', status)
      res.redirect(url.toString())
    }

    try {
      const code = typeof req.query['code'] === 'string' ? req.query['code'] : ''
      const hostname = typeof req.query['hostname'] === 'string' ? req.query['hostname'] : undefined
      const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined
      const nonce = typeof req.cookies?.[NONCE_COOKIE] === 'string' ? req.cookies[NONCE_COOKIE] : ''

      if (typeof req.query['error'] === 'string' || !code) {
        throw new Error('pCloud OAuth was denied')
      }

      if (readPcloudState(state) !== nonce) {
        throw new Error('pCloud OAuth state is invalid')
      }

      await this.pcloud.connect(code, hostname ?? '')
      res.clearCookie(NONCE_COOKIE, { path: '/' })
      back('ok')
    } catch (error) {
      console.error(error)
      res.clearCookie(NONCE_COOKIE, { path: '/' })
      back('error')
    }
  }
}
