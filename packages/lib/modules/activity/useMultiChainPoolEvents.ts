'use client'

import { useApolloClient } from '@apollo/client/react'
import {
  GetPoolEventsDocument,
  GqlChain,
  GqlPoolEventType,
} from '@repo/lib/shared/services/api/generated/graphql'
import { useQuery as useReactQuery } from '@tanstack/react-query'
import { PoolEventItem } from '../pool/usePoolEvents'
import { mergeMultiChainPoolEvents } from './activity.helpers'

export const ACTIVITY_POLL_INTERVAL_MS = 10_000

type UseMultiChainPoolEventsParams = {
  chains: GqlChain[]
  first: number
  type?: GqlPoolEventType
}

/**
 * Frontier's `poolEvents` GraphQL resolver enforces one chain per request.
 * Query each active chain in parallel and merge by newest timestamp.
 */
export function useMultiChainPoolEvents({ chains, first, type }: UseMultiChainPoolEventsParams) {
  const apolloClient = useApolloClient()
  const sortedChains = [...chains].sort()

  const query = useReactQuery({
    queryKey: ['all-pools-activity-events', sortedChains.join(','), first, type ?? 'ALL'],
    queryFn: async (): Promise<PoolEventItem[]> => {
      const results = await Promise.allSettled(
        sortedChains.map(async chain => {
          const response = await apolloClient.query({
            query: GetPoolEventsDocument,
            variables: {
              chainIn: [chain],
              first,
              skip: 0,
              type,
            },
            fetchPolicy: 'network-only',
          })

          return response.data?.poolEvents ?? []
        })
      )

      const fulfilled = results
        .filter(
          (result): result is PromiseFulfilledResult<PoolEventItem[]> =>
            result.status === 'fulfilled'
        )
        .map(result => result.value)

      if (fulfilled.length === 0 && results.length > 0) {
        const firstRejected = results.find(
          (result): result is PromiseRejectedResult => result.status === 'rejected'
        )

        throw firstRejected?.reason ?? new Error('Failed to fetch pool events')
      }

      return mergeMultiChainPoolEvents(fulfilled, first)
    },
    enabled: sortedChains.length > 0,
    staleTime: ACTIVITY_POLL_INTERVAL_MS,
    refetchInterval: ACTIVITY_POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
  })

  return {
    poolEvents: query.data,
    loading: query.isLoading,
    error: query.error ?? undefined,
  }
}
