import { useService } from '@rabjs/react'
import { I18nService } from './index.ts'

export function useI18n(): I18nService {
  return useService(I18nService)
}
