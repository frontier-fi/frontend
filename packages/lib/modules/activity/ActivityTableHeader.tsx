'use client'

import { Divider, Grid, GridItem, GridProps, Icon, Text, VStack } from '@chakra-ui/react'
import { SortableHeader, Sorting } from '@repo/lib/shared/components/tables/SortableHeader'
import { Globe } from 'lucide-react'
import { SortingBy } from '../pool/PoolDetail/PoolActivity/poolActivity.types'
import { useActivity } from './ActivityProvider'

export function ActivityTableHeader(props: GridProps) {
  const {
    setSortingBy,
    isSortedByTime,
    isSortedByValue,
    isSortedByAction,
    toggleSorting,
    setSorting,
    sortingBy,
    sorting,
    setSkip,
  } = useActivity()

  const handleSort = (newSortingBy: SortingBy) => {
    if (sortingBy === newSortingBy) {
      toggleSorting()
    } else {
      setSortingBy(newSortingBy)
      setSorting(newSortingBy === SortingBy.action ? Sorting.asc : Sorting.desc)
      setSkip(0)
    }
  }

  return (
    <>
      <Divider w="full" />
      <Grid {...props} py="xs" w="full">
        <GridItem>
          <VStack align="start" w="full">
            <Icon as={Globe} boxSize="5" color="font.primary" />
          </VStack>
        </GridItem>
        <GridItem>
          <Text fontWeight="bold">Pool</Text>
        </GridItem>
        <GridItem>
          <Text fontWeight="bold">User</Text>
        </GridItem>
        <SortableHeader
          isSorted={isSortedByAction}
          label="Action"
          onSort={handleSort}
          sorting={sorting}
        />
        <GridItem>
          <Text fontWeight="bold">Transaction details</Text>
        </GridItem>
        <SortableHeader
          align="right"
          isSorted={isSortedByValue}
          label="Value"
          onSort={handleSort}
          sorting={sorting}
        />
        <SortableHeader
          align="right"
          isSorted={isSortedByTime}
          label="Time"
          onSort={handleSort}
          sorting={sorting}
        />
      </Grid>
    </>
  )
}
