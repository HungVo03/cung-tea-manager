import { createContext, useContext, useRef, type PointerEvent } from 'react'
import { Button } from '../components/ui'

export type ReviewQueue = {
  contains: (id: string) => boolean
  enqueue: (id: string, action: () => Promise<boolean>) => void
  undo: (id: string) => void
}
export const ReviewQueueContext = createContext<ReviewQueue | undefined>(undefined)

export function useSwipeReview() {
  const queue = useContext(ReviewQueueContext)
  const origin = useRef<{ id: number; x: number; y: number }>(undefined)
  const swiped = useRef(false)
  return {
    queue,
    consumeClick: () => {
      const ignore = swiped.current
      swiped.current = false
      return ignore
    },
    bind: (id: string, action?: () => Promise<boolean>) => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        swiped.current = false
        if (!action || !queue || event.pointerType === 'mouse' || queue.contains(id)) return
        origin.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
      },
      onPointerCancel: () => {
        origin.current = undefined
      },
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        const start = origin.current
        origin.current = undefined
        if (!start || start.id !== event.pointerId || !action || !queue) return
        const distance = event.clientX - start.x
        if (distance >= 64 && distance > 1.5 * Math.abs(event.clientY - start.y)) {
          swiped.current = true
          queue.enqueue(id, action)
        }
      },
    }),
  }
}

export function UndoReview({ id, label }: { id: string; label: string }) {
  const queue = useContext(ReviewQueueContext)
  if (!queue?.contains(id)) return null
  return (
    <div className="admin-undo" role="status">
      <span>{label}</span>
      <Button size="sm" variant="secondary" onClick={() => queue.undo(id)}>
        Hoàn tác
      </Button>
    </div>
  )
}
