'use client'

import {
  Box,
  Grid,
  GridItem,
  GridProps,
  HStack,
  Link,
  Skeleton,
  Text,
  useTheme,
} from '@chakra-ui/react'
import FadeInOnView from '@repo/lib/shared/components/containers/FadeInOnView'
import { NetworkIcon } from '@repo/lib/shared/components/icons/NetworkIcon'
import { useCurrency } from '@repo/lib/shared/hooks/useCurrency'
import { abbreviateAddress } from '@repo/lib/shared/utils/addresses'
import { getBlockExplorerTxUrl } from '@repo/lib/shared/utils/blockExplorer'
import { formatDistanceToNow, secondsToMilliseconds } from 'date-fns'
import { ArrowUpRight } from 'lucide-react'
import NextLink from 'next/link'
import { PoolActivityTransactionDetails } from '../pool/PoolDetail/PoolActivityTable/PoolActivityTableRow'
import { PoolListTokenPills } from '../pool/PoolList/PoolListTokenPills'
import { EnsOrAddress } from '../user/EnsOrAddress'
import { AllPoolsActivityEvent, getActivityPoolPath } from './activity.helpers'

interface Props extends GridProps {
  event: AllPoolsActivityEvent
  isLoadingPools: boolean
}

export function ActivityTableRow({ event, isLoadingPools, ...rest }: Props) {
  const { toCurrency } = useCurrency()
  const theme = useTheme()
  const poolHref = getActivityPoolPath(event.chain, event.poolId, event.pool)

  return (
    <FadeInOnView>
      <Box
        _hover={{
          bg: 'background.level0',
        }}
        rounded="md"
        transition="all 0.2s ease-in-out"
        w="full"
      >
        <Grid {...rest} py={{ base: 'ms', md: 'md' }}>
          <GridItem>
            <NetworkIcon chain={event.chain} size={6} />
          </GridItem>
          <GridItem minW="0">
            {event.pool ? (
              <Box display="inline-flex" maxW="full" role="group">
                <Link
                  _hover={{ textDecoration: 'none' }}
                  as={NextLink}
                  display="inline-flex"
                  href={poolHref}
                  maxW="full"
                  prefetch
                >
                  <PoolListTokenPills
                    h={['28px', '32px']}
                    iconSize={18}
                    nameSize="sm"
                    p={['xxs', 'xs']}
                    pool={event.pool}
                    pr={[1.5, 'sm']}
                  />
                </Link>
              </Box>
            ) : isLoadingPools ? (
              <Skeleton height="28px" rounded="full" width="140px" />
            ) : (
              <Link as={NextLink} href={poolHref} prefetch>
                <HStack gap="0.5">
                  <Text fontSize="sm">{abbreviateAddress(event.poolId)}</Text>
                  <Text variant="secondary">
                    <ArrowUpRight size={12} />
                  </Text>
                </HStack>
              </Link>
            )}
          </GridItem>
          <GridItem minW="0">
            <EnsOrAddress chain={event.chain} userAddress={event.userAddress as `0x${string}`} />
          </GridItem>
          <GridItem>
            <HStack>
              <Box
                backgroundImage={
                  theme.semanticTokens?.colors?.chart?.pool?.scatter?.[event.action]?.label
                }
                borderRadius="50%"
                display="inline-block"
                height="2"
                width="2"
              />
              <Text casing="capitalize">{event.action}</Text>
            </HStack>
          </GridItem>
          <GridItem minW="0">
            <PoolActivityTransactionDetails
              action={event.action}
              chain={event.chain}
              px="sm"
              py="2"
              tokens={event.tokens}
            />
          </GridItem>
          <GridItem textAlign="right">
            <Text>{toCurrency(event.usdValue)}</Text>
          </GridItem>
          <GridItem>
            <Link href={getBlockExplorerTxUrl(event.tx, event.chain)} isExternal>
              <HStack gap="0.5" justifyContent="flex-end">
                <Text whiteSpace="nowrap">
                  {formatDistanceToNow(new Date(secondsToMilliseconds(event.timestamp)), {
                    addSuffix: true,
                  })}
                </Text>
                <Text variant="secondary">
                  <ArrowUpRight size={12} />
                </Text>
              </HStack>
            </Link>
          </GridItem>
        </Grid>
      </Box>
    </FadeInOnView>
  )
}
