import {
  Cloud,
  PCloudEntity,
  PCloudResponseError,
  PCloudFileResponse,
  PCloudResponse,
  CloudFolderContent,
  CLoudQueryPayload
} from '../types/cloud'
import { PCloudConnection } from '../models/pcloudConnection.model'
import { HttpClient } from '../utils/http'
import { pcloudHostname } from '../utils/pcloudOauth'
import CloudEntityViewFactory from '../views/CloudEntityViewFactory'

type PcloudSession = {
  accessToken: string
  apiHostname: string
}

type PcloudTokenResponse = {
  result?: number
  error?: string
  access_token?: string
  locationid?: number
}

const pcloudPath = (path: string) => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

let session: PcloudSession | null = null

const rememberSession = (next: PcloudSession) => {
  session = next
}

const currentSession = async (): Promise<PcloudSession> => {
  if (session) {
    return session
  }

  const row = await PCloudConnection.findOne()
  if (!row?.accessToken || !row.apiHostname) {
    throw new Error('pCloud is not connected')
  }

  session = { accessToken: row.accessToken, apiHostname: row.apiHostname }
  return session
}

export default class PCloudApi implements Cloud {
  #client: HttpClient

  constructor() {
    this.#client = new HttpClient()
  }

  authorizeUrl(state: string) {
    const clientId = process.env['PCLOUD_CLIENT_ID']
    const redirectUri = process.env['PCLOUD_REDIRECT_URI']

    if (!clientId || !redirectUri) {
      throw new Error('pCloud OAuth is not configured')
    }

    const url = new URL('https://my.pcloud.com/oauth2/authorize')
    url.searchParams.set('client_id', clientId)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('redirect_uri', redirectUri)
    url.searchParams.set('state', state)
    return url.toString()
  }

  async connect(code: string, hostname: string) {
    const clientId = process.env['PCLOUD_CLIENT_ID']
    const clientSecret = process.env['PCLOUD_CLIENT_SECRET']
    const apiHostname = pcloudHostname(hostname)

    if (!clientId || !clientSecret) {
      throw new Error('pCloud OAuth is not configured')
    }

    const url = new URL(`https://${apiHostname}/oauth2_token`)
    url.searchParams.set('client_id', clientId)
    url.searchParams.set('client_secret', clientSecret)
    url.searchParams.set('code', code)

    const response = await fetch(url)
    const raw = (await response.json()) as PcloudTokenResponse

    if (!raw.access_token) {
      throw new Error(raw.error || 'pCloud OAuth failed')
    }

    await PCloudConnection.findOneAndUpdate(
      {},
      {
        accessToken: raw.access_token,
        apiHostname,
        locationId: typeof raw.locationid === 'number' ? raw.locationid : undefined
      },
      { upsert: true }
    )
    rememberSession({ accessToken: raw.access_token, apiHostname })
  }

  #getFileLink(entity: PCloudFileResponse) {
    return `https://${entity.hosts[0]}${entity.path}`.replace('.mp3', '')
  }

  async #qBuilder(path: string, qMethod?: string) {
    const current = await currentSession()
    const url = new URL(`https://${current.apiHostname}/${qMethod || 'listfolder'}`)
    url.searchParams.set('access_token', current.accessToken)
    url.searchParams.set('path', pcloudPath(path))
    return url.toString()
  }

  async getFolders(payload: CLoudQueryPayload) {
    const { path } = payload

    if (typeof path !== 'string') {
      throw new Error('"path" is required and should be a string for PCloud API')
    }

    const query = await this.#qBuilder(path)

    return await this.#client
      .get<PCloudResponse<PCloudEntity> | PCloudResponseError>(query)
      .then(({ url, data }) => {
        if (!url) {
          throw new Error('"url" property is not found in cloud response')
        }

        if ('error' in data) {
          throw new Error(`${data.result}: ${data.error}`)
        }

        return data.metadata.contents.map((item) => CloudEntityViewFactory.create(item, url))
      })
      .catch((error: unknown) => {
        console.error(error)
        return []
      })
  }

  async getFolderContent(payload: CLoudQueryPayload): Promise<CloudFolderContent> {
    const { path } = payload

    if (typeof path !== 'string') {
      throw new Error('"path" is required and should be a string for PCloud API')
    }

    const query = await this.#qBuilder(`/${path}`)

    return await this.#client.get<PCloudResponse<PCloudEntity> | PCloudResponseError>(query).then(({ url, data }) => {
      if (!url) {
        throw new Error('"url" property is not found in cloud response')
      }

      if ('error' in data) {
        throw new Error(`${data.result}: ${data.error}`)
      }

      return {
        limit: -1,
        offset: 0,
        total: data.metadata.contents.length,
        items: data.metadata.contents.map((item) => CloudEntityViewFactory.create(item, url))
      }
    })
  }

  async getFile(payload: CLoudQueryPayload) {
    const { path, fileType } = payload

    if (typeof path !== 'string') {
      throw new Error('"path" is required and should be a string for PCloud API')
    }

    if (!fileType) {
      throw new Error('"fileType" is required and should be a string for PCloud API')
    }

    const query = await this.#qBuilder(`/${path}`, 'getfilelink')

    return await this.#client
      .get<PCloudFileResponse | PCloudResponseError>(query)
      .then(async ({ data }) => {
        if ('error' in data) {
          throw new Error(`${data.result}: ${data.error}`)
        }

        return this.#getFileLink(data)
      })
      .catch((error: unknown) => {
        console.error(error)
        return undefined
      })
  }
}
