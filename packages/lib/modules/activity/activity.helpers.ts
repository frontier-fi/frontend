import { ButtonGroupOption } from '@repo/lib/shared/components/btns/button-group/ButtonGroup'
import { Sorting } from '@repo/lib/shared/components/tables/SortableHeader'
import { GqlPoolEventType } from '@repo/lib/shared/services/api/generated/graphql'
import { AppChain, GqlPoolEventTypeValues } from '@repo/lib/shared/services/api/graphql-enums'
import { isSameAddress } from '@repo/lib/shared/utils/addresses'
import { fNum } from '@repo/lib/shared/utils/numbers'
import { sortAlphabetically } from '@repo/lib/shared/utils/sorting'
import { BaseVariant, PoolListItem } from '../pool/pool.types'
import { getPoolActivityDateCaption, getPoolActivityTitle } from '../pool/pool.helpers'
import { chainToSlugMap, getPoolPath } from '../pool/pool.utils'
import {
  PoolActivityTab,
  PoolActivityTokens,
  SortingBy,
} from '../pool/PoolDetail/PoolActivity/poolActivity.types'
import { PoolEventItem } from '../pool/usePoolEvents'
import { GetTokenFn } from '../tokens/TokensProvider'
import { ApiToken } from '../tokens/token.types'

export const MAX_ACTIVITY_EVENTS = 100
export const DEFAULT_ACTIVITY_PAGE_SIZE = 10

export const ACTIVITY_TAB_VALUES = ['all', 'adds', 'removes', 'swaps'] as const
export type ActivityTab = PoolActivityTab

export const ACTIVITY_TABS: ButtonGroupOption[] = [
  { value: 'all', label: 'All' },
  { value: 'adds', label: 'Adds' },
  { value: 'removes', label: 'Removes' },
  { value: 'swaps', label: 'Swaps' },
]

export type AllPoolsActivityAction = 'swap' | 'add' | 'remove'

export type AllPoolsActivityEvent = {
  id: string
  poolId: string
  chain: AppChain
  timestamp: number
  userAddress: string
  tx: string
  usdValue: string
  action: AllPoolsActivityAction
  tokens: PoolActivityTokens[]
  pool?: PoolListItem
}

export function toActivityEventType(tab: ActivityTab): GqlPoolEventType | undefined {
  switch (tab) {
    case 'swaps':
      return GqlPoolEventTypeValues.Swap
    case 'adds':
      return GqlPoolEventTypeValues.Add
    case 'removes':
      return GqlPoolEventTypeValues.Remove
    case 'all':
    default:
      return undefined
  }
}

export function getActivityPoolKey(chain: AppChain, poolId: string): string {
  return `${chain}:${poolId.toLowerCase()}`
}

export function getActivityPoolPath(chain: AppChain, poolId: string, pool?: PoolListItem): string {
  if (pool) return getPoolPath(pool)

  const chainSlug = chainToSlugMap[chain]
  return chainSlug ? `/pools/${chainSlug}/${BaseVariant.v3}/${poolId}` : '/pools'
}

function toActivityAction(type: GqlPoolEventType): AllPoolsActivityAction | null {
  switch (type) {
    case GqlPoolEventTypeValues.Add:
      return 'add'
    case GqlPoolEventTypeValues.Remove:
      return 'remove'
    case GqlPoolEventTypeValues.Swap:
      return 'swap'
    default:
      return null
  }
}

function resolveActivityToken(
  address: string,
  chain: AppChain,
  getToken: GetTokenFn,
  pool?: PoolListItem
): ApiToken | undefined {
  return (
    getToken(address, chain) ||
    (pool?.poolTokens.find(poolToken => isSameAddress(poolToken.address, address)) as unknown as
      ApiToken | undefined)
  )
}

export function mapPoolEventToActivity(
  item: PoolEventItem,
  getToken: GetTokenFn,
  poolsByKey: Map<string, PoolListItem>
): AllPoolsActivityEvent | null {
  const action = toActivityAction(item.type)
  if (!action) return null

  const pool = poolsByKey.get(getActivityPoolKey(item.chain, item.poolId))
  const tokens: PoolActivityTokens[] = []

  if (item.__typename === 'GqlPoolAddRemoveEventV3') {
    for (const token of item.tokens) {
      tokens.push({
        address: token.address,
        token: resolveActivityToken(token.address, item.chain, getToken, pool),
        amount: token.amount,
      })
    }
  } else if (item.__typename === 'GqlPoolSwapEventV3') {
    tokens.push({
      address: item.tokenIn.address,
      token: resolveActivityToken(item.tokenIn.address, item.chain, getToken, pool),
      amount: item.tokenIn.amount,
    })

    tokens.push({
      address: item.tokenOut.address,
      token: resolveActivityToken(item.tokenOut.address, item.chain, getToken, pool),
      amount: item.tokenOut.amount,
    })
  }

  return {
    id: item.id,
    poolId: item.poolId,
    chain: item.chain,
    timestamp: item.timestamp,
    userAddress: item.userAddress,
    tx: item.tx,
    usdValue: item.valueUSD.toString(),
    action,
    tokens,
    pool,
  }
}

export function sortActivityEvents(
  events: AllPoolsActivityEvent[],
  sortBy: SortingBy,
  order: Sorting
): AllPoolsActivityEvent[] {
  return [...events].sort((a, b) => {
    let compareValue = a.timestamp - b.timestamp

    switch (sortBy) {
      case SortingBy.time:
        compareValue = a.timestamp - b.timestamp
        break
      case SortingBy.value:
        compareValue = Number(a.usdValue) - Number(b.usdValue)
        break
      case SortingBy.action:
        compareValue = sortAlphabetically(a.action, b.action)
        break
    }

    return order === Sorting.asc ? compareValue : -compareValue
  })
}

export function mergeMultiChainPoolEvents(
  perChainEvents: PoolEventItem[][],
  limit: number
): PoolEventItem[] {
  const seen = new Set<string>()
  const merged: PoolEventItem[] = []

  for (const chainEvents of perChainEvents) {
    for (const event of chainEvents) {
      const key = `${event.chain}:${event.id}`

      if (!seen.has(key)) {
        seen.add(key)
        merged.push(event)
      }
    }
  }

  return merged.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit)
}

export function getActivityTransactionsLabel(
  tab: ActivityTab,
  events: AllPoolsActivityEvent[]
): string {
  const title = getPoolActivityTitle(tab, events.length)
  if (events.length === 0) return `0 ${title}`

  const minDate = Math.min(...events.map(event => event.timestamp))
  return `${fNum('integer', events.length)} ${title} ${getPoolActivityDateCaption(minDate)}`
}
