'use client'

import { Alert, AlertIcon, Box, Skeleton } from '@chakra-ui/react'
import { getPaginationProps } from '@repo/lib/shared/components/pagination/getPaginationProps'
import { Pagination } from '@repo/lib/shared/components/pagination/Pagination'
import { PaginatedTable } from '@repo/lib/shared/components/tables/PaginatedTable'
import { useIsMounted } from '@repo/lib/shared/hooks/useIsMounted'
import { useActivity } from './ActivityProvider'
import { ActivityTableHeader } from './ActivityTableHeader'
import { ActivityTableRow } from './ActivityTableRow'

export function ActivityTable() {
  const isMounted = useIsMounted()

  const {
    paginatedEvents,
    pagination,
    setPagination,
    isLoading,
    isLoadingPools,
    error,
    count,
    showPagination,
  } = useActivity()

  const paginationProps = getPaginationProps(count, pagination, setPagination, true)

  const rowProps = {
    px: { base: 'sm', sm: 'md' },
    gridTemplateColumns: {
      base: '32px minmax(190px, 230px) 155px 85px minmax(200px, 1fr) 85px 155px',
      lg: '32px minmax(210px, 260px) 165px 95px minmax(220px, 1fr) 95px 165px',
    },
    alignItems: 'center',
    gap: { base: 'sm', xl: 'md' },
  }

  if (!isMounted) return <Skeleton height="500px" w="full" />

  if (error && count === 0) {
    return (
      <Alert rounded="md" status="error">
        <AlertIcon />
        Unable to load pool activity right now. Please try again shortly.
      </Alert>
    )
  }

  return (
    <>
      <Box overflowX={{ base: 'auto', '2xl': 'hidden' }} overflowY="hidden" w="full">
        <Box minWidth="1020px">
          <PaginatedTable
            alignItems="flex-start"
            getRowId={event => `${event.chain}:${event.id}`}
            items={paginatedEvents}
            loading={isLoading}
            loadingLength={pagination.pageSize}
            noItemsFoundLabel="No pool events found"
            paginationProps={paginationProps}
            position="relative"
            renderTableHeader={() => <ActivityTableHeader {...rowProps} />}
            renderTableRow={({ item }) => (
              <ActivityTableRow event={item} isLoadingPools={isLoadingPools} {...rowProps} />
            )}
            showPagination={false}
            w="full"
          />
        </Box>
      </Box>
      {showPagination && (
        <Box pt="md">
          <Pagination {...paginationProps} />
        </Box>
      )}
    </>
  )
}
