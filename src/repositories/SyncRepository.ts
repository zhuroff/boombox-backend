import { listCloudAdapters } from '../clouds/registry'
import { SyncRepository } from '../types/sync'

export default class SyncRepositoryContract implements SyncRepository {
  async fetchCloudFolders(root: string) {
    return await Promise.all(
      listCloudAdapters().map(async (cloudAPI) => await cloudAPI.getFolders({ path: root, limit: 5000 }))
    )
  }
}
