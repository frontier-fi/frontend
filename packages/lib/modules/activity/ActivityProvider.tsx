'use client'

import { useQuery } from '@apollo/client/react'
import { ButtonGroupOption } from '@repo/lib/shared/components/btns/button-group/ButtonGroup'
import { PaginationState } from '@repo/lib/shared/components/pagination/pagination.types'
import { Sorting } from '@repo/lib/shared/components/tables/SortableHeader'
import { GetPoolsDocument, GqlChain } from '@repo/lib/shared/services/api/generated/graphql'
import { useMandatoryContext } from '@repo/lib/shared/utils/contexts'
import { PropsWithChildren, createContext, useCallback, useMemo, useState } from 'react'
import { PoolListItem } from '../pool/pool.types'
import { SortingBy } from '../pool/PoolDetail/PoolActivity/poolActivity.types'
import { useTokens } from '../tokens/TokensProvider'
import {
  ACTIVITY_TABS,
  ActivityTab,
  AllPoolsActivityEvent,
  DEFAULT_ACTIVITY_PAGE_SIZE,
  MAX_ACTIVITY_EVENTS,
  getActivityPoolKey,
  getActivityTransactionsLabel,
  mapPoolEventToActivity,
  sortActivityEvents,
  toActivityEventType,
} from './activity.helpers'
import { useActivityQueryState } from './useActivityQueryState'
import { useMultiChainPoolEvents } from './useMultiChainPoolEvents'

export type ActivityContextResponse = ReturnType<typeof useActivityLogic>
export const ActivityContext = createContext<ActivityContextResponse | null>(null)

export function useActivityLogic() {
  const {
    activeTabType,
    setActiveTabType,
    networks,
    activeChains,
    supportedNetworks,
    toggleNetwork: toggleNetworkState,
    setNetworks: setNetworksState,
  } = useActivityQueryState()

  const { getToken } = useTokens()
  const [sorting, setSorting] = useState<Sorting>(Sorting.desc)
  const [sortingBy, setSortingBy] = useState<SortingBy>(SortingBy.time)
  const [first, setFirst] = useState(DEFAULT_ACTIVITY_PAGE_SIZE)
  const [skip, setSkip] = useState(0)

  const activeTab = useMemo(
    () => ACTIVITY_TABS.find(tab => tab.value === activeTabType) ?? ACTIVITY_TABS[0]!,
    [activeTabType]
  )

  const setActiveTab = useCallback(
    (option: ButtonGroupOption) => {
      setSkip(0)
      setActiveTabType(option.value as ActivityTab)
    },
    [setActiveTabType]
  )

  const toggleNetwork = useCallback(
    (checked: boolean, network: GqlChain) => {
      setSkip(0)
      toggleNetworkState(checked, network)
    },
    [toggleNetworkState]
  )

  const setNetworks = useCallback(
    (value: GqlChain[] | null) => {
      setSkip(0)
      setNetworksState(value)
    },
    [setNetworksState]
  )

  const {
    loading: isLoadingEvents,
    poolEvents: rawPoolEvents,
    error,
  } = useMultiChainPoolEvents({
    chains: activeChains,
    first: MAX_ACTIVITY_EVENTS,
    type: toActivityEventType(activeTabType),
  })

  const poolRefs = useMemo(() => {
    const uniqueKeys = new Set<string>()
    const idSet = new Set<string>()
    const chainSet = new Set<GqlChain>()

    for (const event of rawPoolEvents ?? []) {
      const normalizedId = event.poolId.toLowerCase()
      uniqueKeys.add(getActivityPoolKey(event.chain, normalizedId))
      idSet.add(normalizedId)
      chainSet.add(event.chain)
    }

    return {
      ids: Array.from(idSet).sort(),
      chains: Array.from(chainSet).sort(),
      uniqueKeyCount: uniqueKeys.size,
    }
  }, [rawPoolEvents])

  const {
    data: poolsData,
    previousData: previousPoolsData,
    loading: isLoadingPools,
  } = useQuery(GetPoolsDocument, {
    variables: {
      first: Math.max(poolRefs.uniqueKeyCount, 1),
      where: {
        idIn: poolRefs.ids,
        chainIn: poolRefs.chains,
      },
    },
    skip: poolRefs.ids.length === 0 || poolRefs.chains.length === 0,
  })

  const poolsByKey = useMemo(() => {
    const map = new Map<string, PoolListItem>()

    for (const pool of previousPoolsData?.pools ?? []) {
      map.set(getActivityPoolKey(pool.chain, pool.id), pool)
    }

    for (const pool of poolsData?.pools ?? []) {
      map.set(getActivityPoolKey(pool.chain, pool.id), pool)
    }

    return map
  }, [poolsData?.pools, previousPoolsData?.pools])

  const events = useMemo(() => {
    const rawEvents = rawPoolEvents ?? []
    const mapped: AllPoolsActivityEvent[] = []

    for (const item of rawEvents) {
      const activityEvent = mapPoolEventToActivity(item, getToken, poolsByKey)
      if (activityEvent) mapped.push(activityEvent)
    }

    return mapped
  }, [rawPoolEvents, getToken, poolsByKey])

  const count = events.length

  const clampedSkip = count > 0 && skip >= count ? 0 : skip

  const pagination: PaginationState = useMemo(
    () => ({
      pageIndex: Math.floor(clampedSkip / first),
      pageSize: first,
    }),
    [clampedSkip, first]
  )

  const setPagination = useCallback((newPagination: PaginationState) => {
    setFirst(newPagination.pageSize)
    setSkip(newPagination.pageIndex * newPagination.pageSize)
  }, [])

  const paginatedEvents = useMemo(() => {
    const sorted = sortActivityEvents(events, sortingBy, sorting)
    const start = pagination.pageIndex * pagination.pageSize
    return sorted.slice(start, start + pagination.pageSize)
  }, [events, sortingBy, sorting, pagination.pageIndex, pagination.pageSize])

  const toggleSorting = useCallback(() => {
    setSorting(current => (current === Sorting.asc ? Sorting.desc : Sorting.asc))
  }, [])

  const showPagination = count > pagination.pageSize

  const transactionsLabel = useMemo(
    () => getActivityTransactionsLabel(activeTabType, events),
    [activeTabType, events]
  )

  return {
    isLoading: isLoadingEvents && !rawPoolEvents,
    isLoadingPools,
    error,
    activeTab,
    tabsList: ACTIVITY_TABS,
    networks,
    supportedNetworks,
    events,
    paginatedEvents,
    count,
    transactionsLabel,
    pagination,
    showPagination,
    sorting,
    sortingBy,
    isSortedByTime: sortingBy === SortingBy.time,
    isSortedByValue: sortingBy === SortingBy.value,
    isSortedByAction: sortingBy === SortingBy.action,
    setSorting,
    toggleSorting,
    setSortingBy,
    setActiveTab,
    toggleNetwork,
    setNetworks,
    setPagination,
    setSkip,
  }
}

export function ActivityProvider({ children }: PropsWithChildren) {
  const hook = useActivityLogic()
  return <ActivityContext.Provider value={hook}>{children}</ActivityContext.Provider>
}

export const useActivity = (): ActivityContextResponse =>
  useMandatoryContext(ActivityContext, 'Activity')
