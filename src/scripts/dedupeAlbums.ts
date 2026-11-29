import dotenv from 'dotenv'
import mongoose, { Types } from 'mongoose'
import { Album } from '../models/album.model'
import AlbumRepositoryContract from '../repositories/AlbumRepository'
import CategoryRepositoryContract from '../repositories/CategoryRepository'
import CollectionRepositoryContract from '../repositories/CollectionRepository'
import CompilationRepositoryContract from '../repositories/CompilationRepository'
import TrackRepositoryContract from '../repositories/TrackRepository'
import AlbumService from '../services/AlbumService'
import CategoryService from '../services/CategoryService'
import CollectionService from '../services/CollectionService'
import CompilationService from '../services/CompilationService'
import TrackService from '../services/TrackService'

dotenv.config()

type AlbumRow = {
  _id: Types.ObjectId
  title: string
  folderName: string
  path: string
  dateCreated?: Date
  note?: string
}

const noteText = (note?: string) => (note ?? '').replace(/<[^>]+>/g, '').trim()

const hasNote = (album: AlbumRow) => noteText(album.note).length > 0

const byAge = (left: AlbumRow, right: AlbumRow) => {
  const time = (left.dateCreated?.getTime() ?? 0) - (right.dateCreated?.getTime() ?? 0)
  if (time !== 0) {
    return time
  }

  return String(left._id).localeCompare(String(right._id))
}

const chooseKeeper = (rows: AlbumRow[]) => {
  const noted = rows.filter(hasNote).sort(byAge)
  return noted[0] ?? [...rows].sort(byAge)[0]
}

const albumService = () => {
  const albumRepository = new AlbumRepositoryContract()
  const categoryService = new CategoryService(new CategoryRepositoryContract(), albumRepository)
  const collectionService = new CollectionService(new CollectionRepositoryContract(), albumRepository)
  const compilationService = new CompilationService(new CompilationRepositoryContract(), new TrackRepositoryContract())
  const trackService = new TrackService(new TrackRepositoryContract())
  return new AlbumService(albumRepository, categoryService, collectionService, compilationService, trackService)
}

const main = async () => {
  const uri = process.env['MONGO_URI']
  if (!uri) {
    throw new Error('MONGO_URI is missing')
  }

  const apply = process.argv.includes('--apply')
  await mongoose.connect(uri)

  const albums = await Album.find(
    {},
    {
      title: 1,
      folderName: 1,
      path: 1,
      dateCreated: 1,
      note: 1
    }
  ).lean<AlbumRow[]>()

  const grouped = new Map<string, AlbumRow[]>()
  for (const album of albums) {
    const key = album.folderName
    const group = grouped.get(key)
    if (group) {
      group.push(album)
    } else {
      grouped.set(key, [album])
    }
  }

  const drops: AlbumRow[] = []
  let groups = 0

  for (const [folderName, rows] of grouped) {
    if (rows.length < 2) {
      continue
    }

    groups += 1
    const keeper = chooseKeeper(rows)
    if (!keeper) {
      continue
    }

    const copies = rows.filter((row) => String(row._id) !== String(keeper._id))
    console.log(`keep  ${keeper._id.toString()}  ${folderName}${hasNote(keeper) ? '  note' : ''}`)
    for (const copy of copies) {
      console.log(`drop  ${copy._id.toString()}  ${copy.title}  ${copy.path}`)
      drops.push(copy)
    }
  }

  console.log(`groups ${groups}, duplicates ${drops.length}`)

  if (!apply) {
    console.log('Dry run. Pass --apply to delete the dropped rows.')
    await mongoose.disconnect()
    return
  }

  const service = albumService()
  for (const copy of drops) {
    await service.removeAlbum(copy._id)
    console.log(`deleted ${copy._id.toString()}`)
  }

  await mongoose.disconnect()
}

main().catch(async (error: unknown) => {
  console.error(error)
  await mongoose.disconnect()
  process.exitCode = 1
})
