import type { Tables } from '../../../packages/contracts/src/index.ts'
export interface Repository {
  run<T>(write: boolean, task: (db: Tables) => Promise<T> | T): Promise<T>
}
export function coordinated(
  load: () => Promise<Tables>,
  save: (db: Tables, before: Tables) => Promise<void>,
): Repository {
  let queue = Promise.resolve()
  return {
    run<T>(write: boolean, task: (data: Tables) => Promise<T> | T) {
      const result = queue.then(async () => {
        const before = await load()
        const db = write ? structuredClone(before) : before
        const value = await task(db)
        if (write) await save(db, before)
        return value
      })
      queue = result.then(
        () => undefined,
        () => undefined,
      )
      return result
    },
  }
}
