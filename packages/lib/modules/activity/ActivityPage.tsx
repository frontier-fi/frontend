'use client'

import { Box, Card, Heading, HStack, Skeleton, Stack, Text, VStack } from '@chakra-ui/react'
import { PROJECT_CONFIG } from '@repo/lib/config/getProjectConfig'
import ButtonGroup from '@repo/lib/shared/components/btns/button-group/ButtonGroup'
import { DefaultPageContainer } from '@repo/lib/shared/components/containers/DefaultPageContainer'
import { BoundaryError } from '@repo/lib/shared/components/errors/ErrorBoundary'
import { Suspense } from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { hasMultipleNetworks } from '../pool/pool.utils'
import { PoolNetworkFilters } from '../pool/PoolList/PoolListFilters'
import { ActivityProvider, useActivity } from './ActivityProvider'
import { ActivityTable } from './ActivityTable'

function ActivityCardContent() {
  const {
    transactionsLabel,
    activeTab,
    tabsList,
    setActiveTab,
    networks,
    supportedNetworks,
    toggleNetwork,
    setNetworks,
    isLoading,
  } = useActivity()

  const showNetworkFilters = hasMultipleNetworks(supportedNetworks)

  return (
    <Card w="full">
      <Stack
        alignItems={{ base: 'stretch', md: 'center' }}
        direction={{ base: 'column', md: 'row' }}
        justify="space-between"
        spacing="md"
        w="full"
      >
        <VStack alignItems="flex-start" gap="0.5">
          <Heading fontWeight="bold" size="h5">
            Pool activity
          </Heading>
          {isLoading ? (
            <Skeleton height="20px" w="140px" />
          ) : (
            <Text fontSize="sm" fontWeight="medium" variant="secondary">
              {transactionsLabel}
            </Text>
          )}
        </VStack>

        <HStack
          justify={{ base: 'space-between', md: 'flex-end' }}
          spacing="sm"
          w={{ base: 'full', md: 'auto' }}
          wrap="wrap"
        >
          <ButtonGroup
            currentOption={activeTab}
            groupId="all-pools-activity"
            onChange={setActiveTab}
            options={tabsList}
            size="xxs"
          />
          {showNetworkFilters && (
            <Box maxW={{ base: 'full', sm: '220px' }} minW="170px">
              <PoolNetworkFilters
                mb="0"
                py="xs"
                setNetworks={setNetworks}
                size="sm"
                toggledNetworks={networks}
                toggleNetwork={toggleNetwork}
              />
            </Box>
          )}
        </HStack>
      </Stack>

      <Box mt="4">
        <ErrorBoundary FallbackComponent={BoundaryError}>
          <ActivityTable />
        </ErrorBoundary>
      </Box>
    </Card>
  )
}

export function ActivityPage() {
  return (
    <DefaultPageContainer minH="100vh">
      <VStack align="start" spacing="xl" w="full">
        <VStack align="start" spacing="xs" w="full">
          <Heading as="h1" size="h2" variant="special">
            Activity
          </Heading>
          <Text color="font.secondary">
            {`Latest swaps, adds, and removes across all ${PROJECT_CONFIG.projectName} pools.`}
          </Text>
        </VStack>

        <Suspense fallback={<Skeleton height="500px" rounded="lg" w="full" />}>
          <ActivityProvider>
            <ActivityCardContent />
          </ActivityProvider>
        </Suspense>
      </VStack>
    </DefaultPageContainer>
  )
}
