import { AlbumDocument } from '../models/album.model'
import { SyncRepository } from '../types/sync'
import { CloudEntity } from '../types/cloud'
import AlbumService from './AlbumService'

const uniqueCloudFolders = (cloudFolders: CloudEntity[]) => {
  const seen = new Set<string>()
  const unique: CloudEntity[] = []

  for (const folder of cloudFolders) {
    if (seen.has(folder.title)) {
      continue
    }

    seen.add(folder.title)
    unique.push(folder)
  }

  return unique
}

const noteText = (note?: string | null) => (note ?? '').replace(/<[^>]+>/g, '').trim()

const byAge = (left: AlbumDocument, right: AlbumDocument) => {
  const time = (left.dateCreated?.getTime() ?? 0) - (right.dateCreated?.getTime() ?? 0)
  if (time !== 0) {
    return time
  }

  return String(left._id).localeCompare(String(right._id))
}

const albumsByFolderName = (dbFolders: AlbumDocument[]) => {
  const grouped = new Map<string, AlbumDocument[]>()

  for (const folder of dbFolders) {
    const group = grouped.get(folder.folderName)
    if (group) {
      group.push(folder)
    } else {
      grouped.set(folder.folderName, [folder])
    }
  }

  for (const group of grouped.values()) {
    const noted = group.filter((folder) => noteText(folder.note).length > 0).sort(byAge)
    const rest = group.filter((folder) => noteText(folder.note).length === 0).sort(byAge)
    group.splice(0, group.length, ...noted, ...rest)
  }

  return grouped
}

export default class SyncService {
  #root = 'MelodyMap/Collection'

  constructor(
    private repository: SyncRepository,
    private albumService: AlbumService
  ) {}

  async synchronize() {
    const cloudFoldersRes = await this.repository.fetchCloudFolders(`/${this.#root}`)
    const dbFolders = await this.albumService.getAlbumDocs()
    const cloudFolders = uniqueCloudFolders(cloudFoldersRes.flatMap((el) => el ?? []))
    return await this.dbUpdateSplitter(cloudFolders, dbFolders)
  }

  async dbUpdateSplitter(cloudFolders: CloudEntity[], dbFolders: AlbumDocument[]) {
    const cloud = uniqueCloudFolders(cloudFolders)

    if (!dbFolders.length && !cloud.length) {
      return Promise.resolve({
        added: [],
        updated: [],
        deleted: [],
        invalid: []
      })
    }

    if (!cloud.length && dbFolders.length) {
      const deleted = await this.albumService.removeAlbums(dbFolders.map(({ _id }) => _id))
      return {
        added: [],
        updated: [],
        invalid: [],
        deleted
      }
    }

    if (!dbFolders.length && cloud.length) {
      return await this.albumService.createAlbums(cloud)
    }

    const dbFoldersMap = albumsByFolderName(dbFolders)
    const albumsToAdd: CloudEntity[] = []
    const albumsToFix: { album: AlbumDocument; cloudFolder: CloudEntity }[] = []
    const albumsToDelete: AlbumDocument['_id'][] = []

    cloud.forEach((folder) => {
      const rows = dbFoldersMap.get(folder.title)

      if (rows?.length) {
        const [keeper, ...copies] = rows
        if (keeper && keeper.cloudURL !== folder.cloudURL) {
          albumsToFix.push({ album: keeper, cloudFolder: folder })
        }
        albumsToDelete.push(...copies.map((copy) => copy._id))
        dbFoldersMap.delete(folder.title)
      } else {
        albumsToAdd.push(folder)
      }
    })

    for (const rows of dbFoldersMap.values()) {
      albumsToDelete.push(...rows.map((row) => row._id))
    }

    const deletedAlbums = albumsToDelete.length ? await this.albumService.removeAlbums(albumsToDelete) : []

    const addedAlbums = albumsToAdd.length
      ? await this.albumService.createAlbums(albumsToAdd)
      : { added: [], invalid: [] }

    const fixedAlbums = albumsToFix.length ? await this.albumService.updateAlbumsClouds(albumsToFix) : []

    return {
      ...addedAlbums,
      updated: fixedAlbums,
      deleted: deletedAlbums
    }
  }
}
