import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { databaseSchema } from '../../../packages/contracts/src/index.ts'
import { coordinated } from './repository.ts'
import { seed } from './seed.ts'
export function fileRepository(path: string) {
  return coordinated(
    async () => {
      try {
        return databaseSchema.parse(JSON.parse(await readFile(path, 'utf8')))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        return seed()
      }
    },
    async (db) => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(`${path}.tmp`, JSON.stringify(db))
      await rename(`${path}.tmp`, path)
    },
  )
}
