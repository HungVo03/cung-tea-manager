import type { Tables } from '../../../packages/contracts/src/index.ts'
export interface Repository {
  run<T>(write: boolean, task: (db: Tables) => Promise<T> | T): Promise<T>
  serialize?<T>(task: () => Promise<T> | T): Promise<T>
}
export function coordinated(
  load: () => Promise<Tables>,
  save: (db: Tables, before: Tables) => Promise<void>,
): Repository & { serialize<T>(task: () => Promise<T> | T): Promise<T> } {
  let queue = Promise.resolve()
  const serialize = <T>(task: () => Promise<T> | T) => {
    const result = queue.then(() => task())
    queue = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }
  return {
    serialize,
    run<T>(write: boolean, task: (data: Tables) => Promise<T> | T) {
      return serialize(async () => {
        const before = await load()
        const db = write ? structuredClone(before) : before
        const value = await task(db)
        if (write) await save(db, before)
        return value
      })
    },
  }
}
