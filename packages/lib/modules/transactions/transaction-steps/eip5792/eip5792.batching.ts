/*
  Wallets cap how many calls fit in a single EIP-5792 bundle (e.g. MetaMask caps at 10 calls).
  When a wallet enforces a call limit — either known upfront (MetaMask) or reported via
  EIP-5792 error code 5740 — we split pending calls into consecutive smaller batches.
*/

// EIP-5792 error code: "The call bundle is too large for the Wallet to process"
export const BUNDLE_TOO_LARGE_CODE = 5740

// First reduced batch size tried after a wallet refuses a large bundle
export const FALLBACK_MAX_BATCH_CALLS = 10

// MetaMask's EIP-5792 wallet_sendCalls hard cap per bundle
export const METAMASK_MAX_BATCH_CALLS = 10

type ConnectorLike = { id?: string; name?: string } | null | undefined

type ErrorLike = {
  code?: unknown
  message?: unknown
  shortMessage?: unknown
  details?: unknown
  cause?: unknown
  walk?: () => unknown
}

function collectErrorNodes(error: unknown): ErrorLike[] {
  const nodes: ErrorLike[] = []
  const seen = new Set<unknown>()

  const pushChain = (start: unknown) => {
    let current = start as ErrorLike | undefined

    for (let depth = 0; current && typeof current === 'object' && depth < 6; depth++) {
      if (seen.has(current)) break
      seen.add(current)
      nodes.push(current)

      if (typeof current.walk === 'function') {
        const walked = current.walk()

        if (walked && typeof walked === 'object' && !seen.has(walked)) {
          seen.add(walked)
          nodes.push(walked as ErrorLike)
        }
      }

      current = current.cause as ErrorLike | undefined
    }
  }

  pushChain(error)

  return nodes
}

export function isMetaMaskConnector(connector?: ConnectorLike): boolean {
  if (!connector) return false

  const id = connector.id?.toLowerCase() ?? ''

  if (
    id === 'io.metamask' ||
    id.startsWith('io.metamask.') ||
    id === 'metamask' ||
    id === 'metamasksdk'
  ) {
    return true
  }

  const name = connector.name?.toLowerCase() ?? ''
  return name.includes('metamask')
}

export function getDefaultMaxBatchCalls(
  connector?: ConnectorLike,
  isSafeApp = false
): number | undefined {
  if (isSafeApp) return undefined
  if (isMetaMaskConnector(connector)) return METAMASK_MAX_BATCH_CALLS
  return undefined
}

export function isBundleTooLargeError(error: unknown): boolean {
  return collectErrorNodes(error).some(node => {
    if (node.code === BUNDLE_TOO_LARGE_CODE) return true

    return [node.message, node.shortMessage, node.details].some(
      value =>
        typeof value === 'string' &&
        (/bundle is too large/i.test(value) || /batch size cannot exceed/i.test(value))
    )
  })
}

export function parseMaxBatchCallsFromError(error: unknown): number | undefined {
  for (const node of collectErrorNodes(error)) {
    for (const value of [node.details, node.message, node.shortMessage]) {
      if (typeof value !== 'string') continue
      const match = /batch size cannot exceed\s+(\d+)/i.exec(value)
      if (!match) continue

      const parsed = Number.parseInt(match[1]!, 10)
      if (Number.isInteger(parsed) && parsed >= 1) return parsed
    }
  }

  return undefined
}

// Next batch size to attempt after a bundle of failedBatchSize calls was refused as too large
export function getReducedMaxBatchCalls(failedBatchSize: number, error?: unknown): number {
  const reported = parseMaxBatchCallsFromError(error)

  if (reported !== undefined && reported >= 1 && reported < failedBatchSize) {
    return reported
  }

  if (failedBatchSize > FALLBACK_MAX_BATCH_CALLS) return FALLBACK_MAX_BATCH_CALLS
  return Math.max(1, Math.ceil(failedBatchSize / 2))
}

/**
 * Splits steps, in order, into consecutive groups of at most `maxCalls` steps.
 * Order matters: the final action step is last so it always lands after approvals/swaps.
 */
export function chunkSteps<T>(steps: T[], maxCalls: number): T[][] {
  if (steps.length === 0) return []
  if (!Number.isFinite(maxCalls)) return [steps.slice()]

  const size = Math.max(1, Math.floor(maxCalls))
  const chunks: T[][] = []

  for (let i = 0; i < steps.length; i += size) {
    chunks.push(steps.slice(i, i + size))
  }

  return chunks
}
