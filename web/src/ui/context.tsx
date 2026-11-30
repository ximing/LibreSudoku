import { useService } from '@rabjs/react'
import { type AppSnapshot, AppStore } from '../app/store.ts'

/** Access the app-scoped game Service registered by App. */
export function useApp(): { store: AppStore; snapshot: AppSnapshot } {
  const store = useService(AppStore)
  return { store, snapshot: store.getSnapshot() }
}
