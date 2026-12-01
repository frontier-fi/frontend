import { GetPoolEventsDocument } from '@repo/lib/shared/services/api/generated/graphql'
import { GqlChainValues, GqlPoolEventTypeValues } from '@repo/lib/shared/services/api/graphql-enums'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PoolEventItem } from '../pool/usePoolEvents'
import { ACTIVITY_POLL_INTERVAL_MS, useMultiChainPoolEvents } from './useMultiChainPoolEvents'

const mockApolloQuery = vi.fn()

vi.mock('@apollo/client/react', () => ({
  useApolloClient: () => ({
    query: (...args: unknown[]) => mockApolloQuery(...args),
  }),
}))

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })

  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
}

function makeSwapEvent(
  id: string,
  chain: PoolEventItem['chain'],
  timestamp: number
): PoolEventItem {
  return {
    __typename: 'GqlPoolSwapEventV3',
    id,
    poolId: '0x0000000000000000000000000000000000001111',
    chain,
    timestamp,
    tx: `0x${id}`,
    type: GqlPoolEventTypeValues.Swap,
    valueUSD: 100,
    userAddress: '0x0000000000000000000000000000000000002222',
    sender: '0x0000000000000000000000000000000000002222',
    tokenIn: { __typename: 'GqlPoolEventAmount', address: '0x1', amount: '1' },
    tokenOut: { __typename: 'GqlPoolEventAmount', address: '0x2', amount: '2' },
  }
}

describe('useMultiChainPoolEvents', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('queries one chain per request and merges results sorted newest first', async () => {
    mockApolloQuery.mockImplementation(
      async ({ variables }: { variables: { chainIn: string[] } }) => {
        const chain = variables.chainIn[0]

        if (chain === GqlChainValues.Mainnet) {
          return { data: { poolEvents: [makeSwapEvent('m1', GqlChainValues.Mainnet, 300)] } }
        }

        if (chain === GqlChainValues.Base) {
          return { data: { poolEvents: [makeSwapEvent('b1', GqlChainValues.Base, 400)] } }
        }

        return { data: { poolEvents: [makeSwapEvent('d1', GqlChainValues.Monad, 200)] } }
      }
    )

    const { result } = renderHook(
      () =>
        useMultiChainPoolEvents({
          chains: [GqlChainValues.Mainnet, GqlChainValues.Base, GqlChainValues.Monad],
          first: 100,
          type: GqlPoolEventTypeValues.Swap,
        }),
      { wrapper: createWrapper() }
    )

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(mockApolloQuery).toHaveBeenCalledTimes(3)

    for (const call of mockApolloQuery.mock.calls) {
      const arg = call[0] as { query: unknown; variables: { chainIn: string[]; first: number } }
      expect(arg.query).toBe(GetPoolEventsDocument)
      expect(arg.variables.chainIn).toHaveLength(1)
      expect(arg.variables.first).toBe(100)
    }

    expect(result.current.poolEvents?.map(e => e.id)).toEqual(['b1', 'm1', 'd1'])
    expect(result.current.error).toBeUndefined()
  })

  it('returns healthy chain events when one chain request fails', async () => {
    mockApolloQuery.mockImplementation(
      async ({ variables }: { variables: { chainIn: string[] } }) => {
        if (variables.chainIn[0] === GqlChainValues.Monad) {
          throw new Error('Monad indexer unavailable')
        }

        return { data: { poolEvents: [makeSwapEvent('b1', GqlChainValues.Base, 500)] } }
      }
    )

    const { result } = renderHook(
      () =>
        useMultiChainPoolEvents({
          chains: [GqlChainValues.Base, GqlChainValues.Monad],
          first: 100,
        }),
      { wrapper: createWrapper() }
    )

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.poolEvents?.map(e => e.id)).toEqual(['b1'])
    expect(result.current.error).toBeUndefined()
  })

  it('surfaces an error when every chain request fails', async () => {
    mockApolloQuery.mockRejectedValue(new Error('API unreachable'))

    const { result } = renderHook(
      () =>
        useMultiChainPoolEvents({
          chains: [GqlChainValues.Base],
          first: 100,
        }),
      { wrapper: createWrapper() }
    )

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.poolEvents).toBeUndefined()
    expect(result.current.error).toBeInstanceOf(Error)
  })

  it('auto-refreshes every 10 seconds while mounted', async () => {
    vi.useFakeTimers()

    let callCount = 0

    mockApolloQuery.mockImplementation(async () => {
      callCount += 1
      return {
        data: {
          poolEvents: [makeSwapEvent(`b${callCount}`, GqlChainValues.Base, 500 + callCount)],
        },
      }
    })

    const { result } = renderHook(
      () =>
        useMultiChainPoolEvents({
          chains: [GqlChainValues.Base],
          first: 100,
        }),
      { wrapper: createWrapper() }
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(mockApolloQuery).toHaveBeenCalledTimes(1)
    expect(result.current.poolEvents?.map(e => e.id)).toEqual(['b1'])

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVITY_POLL_INTERVAL_MS)
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })

    expect(mockApolloQuery).toHaveBeenCalledTimes(2)
    expect(result.current.poolEvents?.map(e => e.id)).toEqual(['b2'])
  })
})
