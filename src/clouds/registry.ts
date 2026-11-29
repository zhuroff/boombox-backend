import PCloudApi from './cloud.pcloud'
import YandexCloudApi from './cloud.yandex'
import type { CloudApi } from '../types/cloud'

const pcloud = new PCloudApi()

export const cloudsMap = new Map<string, CloudApi>([
  ['https://eapi.pcloud.com', pcloud],
  ['https://api.pcloud.com', pcloud],
  ['https://cloud-api.yandex.net', new YandexCloudApi()]
])

export const getCloudApi = (url: string) => cloudsMap.get(url) as CloudApi

/** One adapter per cloud. Map keys are only origins stored on older rows. */
export const listCloudAdapters = () => [...new Set(cloudsMap.values())]
