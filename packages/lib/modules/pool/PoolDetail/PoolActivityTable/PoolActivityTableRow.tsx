import {
  Box,
  Grid,
  GridItem,
  GridProps,
  HStack,
  Text,
  Link,
  useTheme,
  Badge,
  BadgeProps,
} from '@chakra-ui/react'
import { useCurrency } from '@repo/lib/shared/hooks/useCurrency'
import FadeInOnView from '@repo/lib/shared/components/containers/FadeInOnView'
import { formatDistanceToNow, secondsToMilliseconds } from 'date-fns'
import { ArrowUpRight } from 'lucide-react'
import { PoolActivityEl, PoolActivityTokens } from '../PoolActivity/poolActivity.types'
import { TokenIcon } from '@repo/lib/modules/tokens/TokenIcon'
import { fNum } from '@repo/lib/shared/utils/numbers'
import React from 'react'
import { usePool } from '../../PoolProvider'
import { getBlockExplorerTxUrl } from '@repo/lib/shared/utils/blockExplorer'
import type { AppChain } from '@repo/lib/shared/services/api/graphql-enums'
import { EnsOrAddress } from '@repo/lib/modules/user/EnsOrAddress'

interface Props extends GridProps {
  event: PoolActivityEl
  keyValue: number
}

export function PoolActivityTransactionDetails({
  action,
  tokens,
  chain,
  ...badgeProps
}: {
  action: 'swap' | 'add' | 'remove'
  tokens: PoolActivityTokens[]
  chain?: AppChain
} & BadgeProps) {
  const tokensWithAmount = tokens.filter(token => token.amount !== '0')

  return (
    <HStack wrap="wrap">
      {tokensWithAmount.map((token, index) => {
        const tokenAddress = token.token?.address ?? token.address
        const tokenChain = token.token?.chain ?? chain
        const tokenAlt = token.token?.symbol || tokenAddress || ''

        return (
          <React.Fragment key={`${tokenAddress ?? 'unknown'}-${index}`}>
            <Badge
              {...badgeProps}
              alignItems="center"
              bg="background.level3"
              borderRadius="full"
              display="flex"
              textTransform="none"
            >
              <HStack gap={['xs', 'sm']}>
                <TokenIcon
                  address={tokenAddress}
                  alt={tokenAlt}
                  chain={tokenChain}
                  logoURI={token.token?.logoURI}
                  size={24}
                />
                <Text>{fNum('token', token.amount)}</Text>
              </HStack>
            </Badge>
            {tokensWithAmount.length > 1 && tokensWithAmount.length - 1 > index && (
              <Text>{action === 'swap' ? '→' : '+'}</Text>
            )}
          </React.Fragment>
        )
      })}
    </HStack>
  )
}

export function PoolActivityTableRow({ event, keyValue, ...rest }: Props) {
  const { toCurrency } = useCurrency()
  const theme = useTheme()
  const { chain } = usePool()

  const poolEvent = event[2]

  return (
    <FadeInOnView>
      <Box
        _hover={{
          bg: 'background.level0',
        }}
        key={keyValue}
        px={{ base: '0', sm: 'md' }}
        rounded="md"
        transition="all 0.2s ease-in-out"
        w="full"
      >
        <Grid {...rest} pr="4" py={{ base: 'ms', md: 'md' }}>
          <GridItem>
            <EnsOrAddress chain={chain} userAddress={poolEvent.userAddress as `0x${string}`} />
          </GridItem>
          <GridItem>
            <HStack>
              <Box
                backgroundImage={
                  theme.semanticTokens?.colors?.chart?.pool?.scatter?.[poolEvent.action]?.label
                }
                borderRadius="50%"
                display="inline-block"
                height="2"
                width="2"
              />
              <Text casing="capitalize">{poolEvent.action}</Text>
            </HStack>
          </GridItem>
          <GridItem>
            <PoolActivityTransactionDetails
              action={poolEvent.action}
              chain={chain}
              px="sm"
              py="2"
              tokens={poolEvent.tokens}
            />
          </GridItem>
          <GridItem textAlign="right">
            <Text>{toCurrency(poolEvent.usdValue)}</Text>
          </GridItem>
          <GridItem>
            <Link href={getBlockExplorerTxUrl(poolEvent.tx, chain)} isExternal>
              <HStack gap="0.5" justifyContent="flex-end">
                <Text>
                  {formatDistanceToNow(new Date(secondsToMilliseconds(event[0])), {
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
