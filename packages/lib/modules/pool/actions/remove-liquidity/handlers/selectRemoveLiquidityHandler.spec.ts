import { GqlPoolTypeValues } from '@repo/lib/shared/services/api/graphql-enums'
import { gyroPoolMock } from '../../../__mocks__/gyroPoolMock'
import { nestedPoolMock } from '../../../__mocks__/nestedPoolMock'
import { RemoveLiquidityType } from '../remove-liquidity.types'
import { selectRemoveLiquidityHandler } from './selectRemoveLiquidityHandler'

describe('selectRemoveLiquidityHandler', () => {
  it.each(['MAINNET', 'BASE', 'MONAD', 'SEPOLIA'] as const)(
    'uses the regular V3 remove handler for nested pools on %s',
    chain => {
      const pool = { ...nestedPoolMock, chain, protocolVersion: 3 as const }

      expect(
        selectRemoveLiquidityHandler(pool, RemoveLiquidityType.Proportional).constructor.name
      ).toBe('ProportionalRemoveLiquidityV3Handler')
    }
  )

  it('uses proportional remove handler for GYROE pools even when SingleToken is requested', () => {
    const pool = {
      ...gyroPoolMock,
      type: GqlPoolTypeValues.GyroE,
      protocolVersion: 3 as const,
      dynamicData: { ...gyroPoolMock.dynamicData, isInRecoveryMode: false },
    }

    expect(
      selectRemoveLiquidityHandler(pool, RemoveLiquidityType.SingleToken).constructor.name
    ).toBe('ProportionalRemoveLiquidityV3Handler')

    expect(
      selectRemoveLiquidityHandler(pool, RemoveLiquidityType.Proportional).constructor.name
    ).toBe('ProportionalRemoveLiquidityV3Handler')
  })

  it('keeps boosted proportional handler for boosted GYROE pools', () => {
    const pool = {
      ...gyroPoolMock,
      type: GqlPoolTypeValues.GyroE,
      protocolVersion: 3 as const,
      tags: ['BOOSTED'],
      dynamicData: { ...gyroPoolMock.dynamicData, isInRecoveryMode: false },
    }

    expect(
      selectRemoveLiquidityHandler(pool, RemoveLiquidityType.SingleToken).constructor.name
    ).toBe('BoostedProportionalRemoveLiquidityV3Handler')
  })

  it('keeps recovery handler for GYROE pools in recovery mode', () => {
    const pool = {
      ...gyroPoolMock,
      type: GqlPoolTypeValues.GyroE,
      protocolVersion: 3 as const,
      dynamicData: { ...gyroPoolMock.dynamicData, isInRecoveryMode: true },
    }

    expect(
      selectRemoveLiquidityHandler(pool, RemoveLiquidityType.SingleToken).constructor.name
    ).toBe('RecoveryRemoveLiquidityHandler')
  })
})
