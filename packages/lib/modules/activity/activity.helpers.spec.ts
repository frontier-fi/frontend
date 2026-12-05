import { Sorting } from '@repo/lib/shared/components/tables/SortableHeader'
import { GqlChainValues, GqlPoolEventTypeValues } from '@repo/lib/shared/services/api/graphql-enums'
import { aGqlPoolMinimalMock } from '@repo/lib/test/msw/builders/gqlPoolMinimal.builders'
import { subDays } from 'date-fns'
import { describe, expect, it, vi } from 'vitest'
import { SortingBy } from '../pool/PoolDetail/PoolActivity/poolActivity.types'
import { PoolEventItem } from '../pool/usePoolEvents'
import { ApiToken } from '../tokens/token.types'
import {
  AllPoolsActivityEvent,
  DEFAULT_ACTIVITY_PAGE_SIZE,
  MAX_ACTIVITY_EVENTS,
  getActivityPoolKey,
  getActivityPoolPath,
  getActivityTransactionsLabel,
  mapPoolEventToActivity,
  mergeMultiChainPoolEvents,
  sortActivityEvents,
  toActivityEventType,
} from './activity.helpers'

function makeToken(overrides: Partial<ApiToken> = {}): ApiToken {
  return {
    address: '0x1111111111111111111111111111111111111111',
    chain: GqlChainValues.Base,
    chainId: 8453,
    decimals: 18,
    name: 'Token A',
    symbol: 'TKA',
    priority: 1,
    tradable: true,
    isErc4626: false,
    logoURI: 'https://example.com/tka.png',
    ...overrides,
  } as ApiToken
}

describe('activity.helpers', () => {
  it('uses 100-event window and 10-row default page size', () => {
    expect(MAX_ACTIVITY_EVENTS).toBe(100)
    expect(DEFAULT_ACTIVITY_PAGE_SIZE).toBe(10)
  })

  it('maps activity tabs to GraphQL event types', () => {
    expect(toActivityEventType('all')).toBeUndefined()
    expect(toActivityEventType('adds')).toBe(GqlPoolEventTypeValues.Add)
    expect(toActivityEventType('removes')).toBe(GqlPoolEventTypeValues.Remove)
    expect(toActivityEventType('swaps')).toBe(GqlPoolEventTypeValues.Swap)
  })

  it('normalizes pool lookup keys by chain and lowercased poolId', () => {
    expect(getActivityPoolKey(GqlChainValues.Mainnet, '0xAbCd')).toBe('MAINNET:0xabcd')
  })

  it('builds pool path from hydrated pool or v3 fallback', () => {
    const pool = aGqlPoolMinimalMock({
      id: '0x0000000000000000000000000000000000001234',
      chain: GqlChainValues.Base,
      protocolVersion: 3,
    })

    expect(getActivityPoolPath(GqlChainValues.Base, pool.id, pool)).toBe(
      `/pools/base/v3/${pool.id}`
    )

    expect(
      getActivityPoolPath(GqlChainValues.Monad, '0x0000000000000000000000000000000000009999')
    ).toBe('/pools/monad/v3/0x0000000000000000000000000000000000009999')
  })

  it('maps swap events, matches pools by chain+id, and resolves tokens', () => {
    const tokenIn = makeToken({
      address: '0x1111111111111111111111111111111111111111',
      symbol: 'WETH',
      chain: GqlChainValues.Base,
    })

    const tokenOut = makeToken({
      address: '0x2222222222222222222222222222222222222222',
      symbol: 'USDC',
      chain: GqlChainValues.Base,
    })

    const basePool = aGqlPoolMinimalMock({
      id: '0x000000000000000000000000000000000000aaaa',
      chain: GqlChainValues.Base,
      protocolVersion: 3,
    })

    const mainnetPool = aGqlPoolMinimalMock({
      id: '0x000000000000000000000000000000000000aaaa',
      chain: GqlChainValues.Mainnet,
      protocolVersion: 3,
    })

    const poolsByKey = new Map([
      [getActivityPoolKey(basePool.chain, basePool.id), basePool],
      [getActivityPoolKey(mainnetPool.chain, mainnetPool.id), mainnetPool],
    ])

    const getToken = vi.fn((address: string) => {
      if (address.toLowerCase() === tokenIn.address.toLowerCase()) return tokenIn
      if (address.toLowerCase() === tokenOut.address.toLowerCase()) return tokenOut
      return undefined
    })

    const swapEvent: PoolEventItem = {
      __typename: 'GqlPoolSwapEventV3',
      id: 'evt-swap-1',
      poolId: '0x000000000000000000000000000000000000AAAA',
      chain: GqlChainValues.Base,
      timestamp: 1_700_000_000,
      tx: '0xtxhash',
      type: GqlPoolEventTypeValues.Swap,
      valueUSD: 1234.5,
      userAddress: '0x3333333333333333333333333333333333333333',
      sender: '0x3333333333333333333333333333333333333333',
      tokenIn: { __typename: 'GqlPoolEventAmount', address: tokenIn.address, amount: '1.5' },
      tokenOut: { __typename: 'GqlPoolEventAmount', address: tokenOut.address, amount: '3000' },
    }

    const mapped = mapPoolEventToActivity(swapEvent, getToken, poolsByKey)

    expect(mapped).toEqual({
      id: 'evt-swap-1',
      poolId: swapEvent.poolId,
      chain: GqlChainValues.Base,
      timestamp: 1_700_000_000,
      userAddress: swapEvent.userAddress,
      tx: '0xtxhash',
      usdValue: '1234.5',
      action: 'swap',
      pool: basePool,
      tokens: [
        { address: tokenIn.address, token: tokenIn, amount: '1.5' },
        { address: tokenOut.address, token: tokenOut, amount: '3000' },
      ],
    })
  })

  it('falls back to pool.poolTokens and preserves raw address for unknown tokens', () => {
    const poolTokenAddress = '0x5555555555555555555555555555555555555555'

    const pool = aGqlPoolMinimalMock({
      id: '0x000000000000000000000000000000000000bbbb',
      chain: GqlChainValues.Mainnet,
      protocolVersion: 3,
      poolTokens: [
        {
          __typename: 'GqlPoolTokenDetail',
          id: 'pt-1',
          address: poolTokenAddress,
          symbol: 'CUSTOM',
          name: 'Custom Token',
          decimals: 18,
          index: 0,
          balance: '100',
          balanceUSD: '100',
          priceRate: '1',
          weight: '0.5',
          hasNestedPool: false,
          isAllowed: true,
          isErc4626: false,
          chain: GqlChainValues.Mainnet,
          chainId: 1,
          logoURI: null,
          canUseBufferForSwaps: null,
          useWrappedForAddRemove: null,
          useUnderlyingForAddRemove: null,
          priceRateProvider: null,
          priceRateProviderData: null,
          nestedPool: null,
          maxDeposit: null,
          maxWithdraw: null,
          underlyingToken: null,
          erc4626ReviewData: null,
        },
      ],
    })

    const unknownAddress = '0x9999999999999999999999999999999999999999'

    const poolsByKey = new Map([[getActivityPoolKey(pool.chain, pool.id), pool]])
    const getToken = vi.fn(() => undefined)

    const addEvent: PoolEventItem = {
      __typename: 'GqlPoolAddRemoveEventV3',
      id: 'evt-add-1',
      poolId: pool.id,
      chain: GqlChainValues.Mainnet,
      timestamp: 1_700_000_100,
      tx: '0xtxadd',
      type: GqlPoolEventTypeValues.Add,
      valueUSD: 500,
      userAddress: '0x4444444444444444444444444444444444444444',
      tokens: [
        {
          __typename: 'GqlPoolEventAmount',
          address: poolTokenAddress.toUpperCase(),
          amount: '10',
          valueUSD: 250,
        },
        {
          __typename: 'GqlPoolEventAmount',
          address: unknownAddress,
          amount: '20',
          valueUSD: 250,
        },
      ],
    }

    const mapped = mapPoolEventToActivity(addEvent, getToken, poolsByKey)

    expect(mapped?.action).toBe('add')
    expect(mapped?.tokens[0]?.token?.symbol).toBe('CUSTOM')
    expect(mapped?.tokens[1]?.token).toBeUndefined()
    expect(mapped?.tokens[1]?.address).toBe(unknownAddress)
  })

  it('sorts events by time, value, and action without mutating the input array', () => {
    const base: Omit<AllPoolsActivityEvent, 'id' | 'timestamp' | 'usdValue' | 'action'> = {
      poolId: '0x1',
      chain: GqlChainValues.Mainnet,
      userAddress: '0x2',
      tx: '0x3',
      tokens: [],
    }

    const events: AllPoolsActivityEvent[] = [
      { ...base, id: 'a', timestamp: 200, usdValue: '50', action: 'swap' },
      { ...base, id: 'b', timestamp: 300, usdValue: '10', action: 'add' },
      { ...base, id: 'c', timestamp: 100, usdValue: '500', action: 'remove' },
    ]

    expect(sortActivityEvents(events, SortingBy.time, Sorting.desc).map(e => e.id)).toEqual([
      'b',
      'a',
      'c',
    ])

    expect(sortActivityEvents(events, SortingBy.value, Sorting.desc).map(e => e.id)).toEqual([
      'c',
      'a',
      'b',
    ])

    expect(sortActivityEvents(events, SortingBy.action, Sorting.asc).map(e => e.id)).toEqual([
      'b',
      'c',
      'a',
    ])

    expect(events.map(e => e.id)).toEqual(['a', 'b', 'c'])
  })

  it('formats transaction summary labels cleanly for zero, single, and multiple events', () => {
    expect(getActivityTransactionsLabel('all', [])).toBe('0 transactions')
    expect(getActivityTransactionsLabel('swaps', [])).toBe('0 swaps')

    const nowSec = Math.floor(Date.now() / 1000)
    const threeDaysAgoSec = Math.floor(subDays(new Date(), 3).getTime() / 1000)

    const base: AllPoolsActivityEvent = {
      id: '1',
      poolId: '0x1',
      chain: GqlChainValues.Mainnet,
      timestamp: nowSec,
      userAddress: '0x2',
      tx: '0x3',
      usdValue: '100',
      action: 'swap',
      tokens: [],
    }

    expect(getActivityTransactionsLabel('swaps', [base])).toBe('1 swap today')

    expect(
      getActivityTransactionsLabel('adds', [base, { ...base, id: '2', timestamp: threeDaysAgoSec }])
    ).toBe('2 adds in last 3 days')
  })

  it('merges per-chain events, deduplicates by chain+id, sorts newest first, and caps at limit', () => {
    const makeEvent = (id: string, chain: PoolEventItem['chain'], timestamp: number) =>
      ({
        __typename: 'GqlPoolSwapEventV3',
        id,
        poolId: '0x1',
        chain,
        timestamp,
        tx: `0x${id}`,
        type: GqlPoolEventTypeValues.Swap,
        valueUSD: 10,
        userAddress: '0x2',
        sender: '0x2',
        tokenIn: { __typename: 'GqlPoolEventAmount', address: '0x3', amount: '1' },
        tokenOut: { __typename: 'GqlPoolEventAmount', address: '0x4', amount: '2' },
      }) as PoolEventItem

    const merged = mergeMultiChainPoolEvents(
      [
        [
          makeEvent('dup', GqlChainValues.Base, 200),
          makeEvent('dup', GqlChainValues.Base, 200),
          makeEvent('old', GqlChainValues.Base, 100),
        ],
        [
          makeEvent('newest', GqlChainValues.Mainnet, 300),
          makeEvent('dup', GqlChainValues.Monad, 250),
        ],
      ],
      3
    )

    expect(merged.map(e => `${e.chain}:${e.id}`)).toEqual([
      'MAINNET:newest',
      'MONAD:dup',
      'BASE:dup',
    ])
  })
})
