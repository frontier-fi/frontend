import { isDev } from '@repo/lib/config/app.config'
import { PROJECT_CONFIG } from '@repo/lib/config/getProjectConfig'
import { ActivityPage } from '@repo/lib/modules/activity/ActivityPage'
import { Metadata } from 'next'
import { notFound } from 'next/navigation'

export const metadata: Metadata = {
  title: `${PROJECT_CONFIG.projectName} Pool Activity`,
  description: `Track the latest swaps, liquidity adds, and removals across all ${PROJECT_CONFIG.projectName} pools.`,
}

export default function ActivityRoutePage() {
  if (!isDev) {
    notFound()
  }

  return <ActivityPage />
}
