'use client'

import type { GqlChain } from '@repo/lib/shared/services/api/generated/graphql'
import { AppChain, GqlChainValues } from '@repo/lib/shared/services/api/graphql-enums'
import { uniq } from 'lodash'
import { parseAsArrayOf, parseAsStringEnum, parseAsStringLiteral, useQueryState } from 'nuqs'
import { useCallback, useEffect, useMemo } from 'react'
import { useSupportedNetworks } from '../chains/useSupportedNetworks'
import { ACTIVITY_TAB_VALUES, ActivityTab } from './activity.helpers'

const activityQueryStateParsers = {
  type: parseAsStringLiteral(ACTIVITY_TAB_VALUES).withDefault('all'),
  networks: parseAsArrayOf(parseAsStringEnum<AppChain>(Object.values(GqlChainValues))).withDefault(
    []
  ),
}

export function useActivityQueryState() {
  const [type, setType] = useQueryState('type', activityQueryStateParsers.type)
  const [networks, setNetworks] = useQueryState('networks', activityQueryStateParsers.networks)

  const supportedNetworks = useSupportedNetworks()

  const activeSelectedNetworks = useMemo(() => {
    const allowedNetworkSet = new Set<string>(supportedNetworks)
    return networks.filter((network): network is GqlChain => allowedNetworkSet.has(network))
  }, [networks, supportedNetworks])

  useEffect(() => {
    if (activeSelectedNetworks.length !== networks.length) {
      setNetworks(activeSelectedNetworks.length > 0 ? activeSelectedNetworks : null)
    }
  }, [activeSelectedNetworks, networks.length, setNetworks])

  const toggleNetwork = useCallback(
    (checked: boolean, network: AppChain) => {
      if (checked) {
        setNetworks(current => uniq([...current, network]))
      } else {
        setNetworks(current => {
          const next = current.filter(chain => chain !== network)
          return next.length ? next : null
        })
      }
    },
    [setNetworks]
  )

  const setActiveTabType = useCallback(
    (nextType: ActivityTab) => {
      setType(nextType === 'all' ? null : nextType)
    },
    [setType]
  )

  const activeChains = useMemo(
    () => (activeSelectedNetworks.length > 0 ? activeSelectedNetworks : supportedNetworks),
    [activeSelectedNetworks, supportedNetworks]
  )

  return {
    activeTabType: type,
    setActiveTabType,
    networks: activeSelectedNetworks,
    activeChains,
    supportedNetworks,
    toggleNetwork,
    setNetworks,
  }
}
