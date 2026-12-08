import { PROJECT_CONFIG } from '@repo/lib/config/getProjectConfig'
import type { AppChain } from '@repo/lib/shared/services/api/graphql-enums'
import { GqlChainValues } from '@repo/lib/shared/services/api/graphql-enums'
import { isSameAddress } from '@repo/lib/shared/utils/addresses'
import { Address, Hex } from 'viem'

/**
 * KyberSwap Aggregator API (https://docs.kyberswap.com/developer-guide/aggregator-api)
 *
 * Each route swaps one tokenIn -> one tokenOut through an official KyberSwap aggregator router.
 */
export const KYBER_AGGREGATOR_API_URL = 'https://aggregator-api.kyberswap.com'

// Native asset placeholder expected by KyberSwap for tokenIn/tokenOut
export const KYBER_NATIVE_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE' as Address

// Official KyberSwap Aggregator router deployments (same deterministic addresses on Ethereum, Base, Monad)
export const KYBER_META_AGGREGATION_ROUTER_V2 =
  '0x6131B5fae19EA4f9D964eAc0408E4408b66337b5' as Address

export const KYBER_AGGREGATION_ROUTER_V3 = '0x6868d319c8c9a78f7d39dc3602c5c917315132d7' as Address

export const DEFAULT_KYBER_ALLOWED_ROUTERS: readonly Address[] = [
  KYBER_META_AGGREGATION_ROUTER_V2,
  KYBER_AGGREGATION_ROUTER_V3,
] as const

const KYBER_CHAIN_SLUGS: Partial<Record<AppChain, string>> = {
  [GqlChainValues.Mainnet]: 'ethereum',
  [GqlChainValues.Base]: 'base',
  [GqlChainValues.Monad]: 'monad',
}

export function getKyberChainSlug(chain: AppChain): string | undefined {
  return KYBER_CHAIN_SLUGS[chain]
}

export function isKyberSupportedChain(chain: AppChain): boolean {
  return !!getKyberChainSlug(chain)
}

export function getAllowedKyberRouters(): Address[] {
  return [...DEFAULT_KYBER_ALLOWED_ROUTERS, ...(PROJECT_CONFIG.kyberswap?.allowedRouters ?? [])]
}

export type KyberApiErrorCode =
  | 'NO_ROUTE'
  | 'RATE_LIMITED'
  | 'UNTRUSTED_ROUTER'
  | 'UNSUPPORTED_CALLDATA_ABI'
  | 'CALLDATA_MISMATCH'
  | 'API_ERROR'

export class KyberApiError extends Error {
  public readonly extra?: Record<string, unknown>

  constructor(
    public readonly code: KyberApiErrorCode,
    message: string,
    options?: { cause?: unknown; extra?: Record<string, unknown> }
  ) {
    super(message, options)
    this.name = 'KyberApiError'
    this.extra = options?.extra
  }
}

export function assertAllowedKyberRouter(
  routerAddress: Address | undefined,
  chain: AppChain
): Address {
  if (!routerAddress) {
    throw new KyberApiError(
      'UNTRUSTED_ROUTER',
      `KyberSwap did not return a router address on ${chain}`,
      {
        extra: {
          kyberErrorCode: 'UNTRUSTED_ROUTER',
          chain,
          routerAddress: null,
        },
      }
    )
  }

  const allowed = getAllowedKyberRouters()
  const isAllowed = allowed.some(candidate => isSameAddress(candidate, routerAddress))

  if (!isAllowed) {
    throw new KyberApiError(
      'UNTRUSTED_ROUTER',
      `Unexpected KyberSwap router address ${routerAddress} on ${chain}`,
      {
        extra: {
          kyberErrorCode: 'UNTRUSTED_ROUTER',
          chain,
          routerAddress,
        },
      }
    )
  }

  return routerAddress
}

// Opaque object returned by GET /routes that must be passed unchanged to POST /route/build
export type KyberRouteSummary = {
  tokenIn: string
  amountIn: string
  tokenOut: string
  amountOut: string
  [key: string]: unknown
}

export type KyberRoute = {
  routeSummary: KyberRouteSummary
  routerAddress: Address
}

export type KyberBuiltRoute = {
  amountIn: string
  amountOut: string
  data: Hex
  routerAddress: Address
  transactionValue: string
}

type KyberResponse<T> = { code: number; message: string; data?: T }

/**
 * Public API rate limit (observed `x-ratelimit-limit: 20, 10`): 20 requests per 10s per IP, and
 * CORS preflights count against it. When the limit is hit, KyberSwap's WAF answers with a 429
 * that carries NO `Access-Control-Allow-Origin` header, so browsers surface it as a CORS error /
 * `TypeError: Failed to fetch` instead of a readable 429.
 *
 * Mitigations:
 * - GET /routes is sent as a CORS "simple request" (no custom headers) so it needs no preflight.
 * - A sliding-window limiter keeps us under the budget (with headroom for POST preflights).
 * - On a 429 or an opaque network failure we pause the whole queue for one window and retry.
 */
export const KYBER_RATE_LIMIT_WINDOW_MS = 10_000
const KYBER_RATE_LIMIT_MAX_REQUESTS = 16
const KYBER_MAX_RETRIES = 1

let dispatchedAt: number[] = []
let blockedUntil = 0
let queueTail: Promise<void> = Promise.resolve()

export function resetKyberThrottleForTests() {
  dispatchedAt = []
  blockedUntil = 0
  queueTail = Promise.resolve()
}

function createAbortError() {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError())

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(createAbortError())
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)

    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function msUntilNextSlot(now: number): number {
  dispatchedAt = dispatchedAt.filter(t => now - t < KYBER_RATE_LIMIT_WINDOW_MS)

  const windowWait =
    dispatchedAt.length >= KYBER_RATE_LIMIT_MAX_REQUESTS
      ? dispatchedAt[0]! + KYBER_RATE_LIMIT_WINDOW_MS - now
      : 0

  return Math.max(0, blockedUntil - now, windowWait)
}

async function waitForThrottleSlot(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw createAbortError()

  const previous = queueTail
  let release!: () => void

  queueTail = new Promise<void>(resolve => {
    release = resolve
  })

  try {
    await previous
    if (signal?.aborted) throw createAbortError()

    let waitMs = msUntilNextSlot(Date.now())

    while (waitMs > 0) {
      await sleepWithAbort(waitMs, signal)
      waitMs = msUntilNextSlot(Date.now())
    }

    if (signal?.aborted) throw createAbortError()
    dispatchedAt.push(Date.now())
  } finally {
    release()
  }
}

/** Assume the rate-limit window is exhausted: hold every queued request until it resets. */
function pauseForRateLimitWindow() {
  blockedUntil = Math.max(blockedUntil, Date.now() + KYBER_RATE_LIMIT_WINDOW_MS)
}

const NO_ROUTE_API_CODES = new Set([4000, 4008, 4221])

function classifyKyberError(status: number, json?: KyberResponse<unknown>): KyberApiErrorCode {
  if (status === 429) return 'RATE_LIMITED'

  const message = json?.message ?? ''

  if (
    status === 404 ||
    (json && NO_ROUTE_API_CODES.has(json.code)) ||
    /route not found|no route|insufficient liquidity/i.test(message)
  ) {
    return 'NO_ROUTE'
  }

  return 'API_ERROR'
}

function isAbort(error: unknown, signal?: AbortSignal) {
  return signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')
}

async function kyberRequest<T>(url: string, init?: RequestInit, attempt = 0): Promise<T> {
  const signal = init?.signal ?? undefined
  await waitForThrottleSlot(signal)

  const isPost = !!init?.body
  const clientId = PROJECT_CONFIG.kyberswap?.clientId

  // Custom headers force a CORS preflight (which also counts against the rate limit). Only POST
  // needs them: its JSON content-type preflights anyway, and its URL is constant so the browser
  // caches that preflight. GET /routes stays header-free so it is sent as a simple request.
  const headers: Record<string, string> = isPost
    ? { 'content-type': 'application/json', ...(clientId ? { 'x-client-id': clientId } : {}) }
    : {}

  const retry = () => {
    pauseForRateLimitWindow()
    return kyberRequest<T>(url, init, attempt + 1)
  }

  let response: Response

  try {
    response = await fetch(url, {
      ...init,
      headers: {
        ...headers,
        ...init?.headers,
      },
    })
  } catch (error) {
    if (isAbort(error, signal)) throw error

    // Most likely a CORS-blocked 429 (the browser hides the status), so back off and retry.
    if (attempt < KYBER_MAX_RETRIES) return retry()

    pauseForRateLimitWindow()

    throw new KyberApiError(
      'RATE_LIMITED',
      'Could not reach KyberSwap, most likely because its rate limit was reached. Please wait a few seconds and try again.',
      { cause: error }
    )
  }

  if (response.status === 429 && attempt < KYBER_MAX_RETRIES) return retry()

  const json = (await response.json().catch(() => undefined)) as KyberResponse<T> | undefined

  if (!response.ok || !json || json.code !== 0 || !json.data) {
    const code = classifyKyberError(response.status, json)

    if (code === 'RATE_LIMITED') pauseForRateLimitWindow()

    const message =
      code === 'RATE_LIMITED'
        ? 'KyberSwap rate limit reached. Please wait a few seconds and try again.'
        : `KyberSwap: ${json?.message || response.statusText || 'request failed'}`

    throw new KyberApiError(code, message)
  }

  return json.data
}

function baseUrl(chain: AppChain) {
  const slug = getKyberChainSlug(chain)
  if (!slug) throw new KyberApiError('API_ERROR', `KyberSwap does not support ${chain}`)
  return `${KYBER_AGGREGATOR_API_URL}/${slug}/api/v1`
}

export async function fetchKyberRoute({
  chain,
  tokenIn,
  tokenOut,
  amountIn,
  signal,
}: {
  chain: AppChain
  tokenIn: Address
  tokenOut: Address
  amountIn: bigint
  signal?: AbortSignal
}): Promise<KyberRoute> {
  const params = new URLSearchParams({
    tokenIn,
    tokenOut,
    amountIn: amountIn.toString(),
  })

  const route = await kyberRequest<KyberRoute>(`${baseUrl(chain)}/routes?${params.toString()}`, {
    signal,
  })

  assertAllowedKyberRouter(route.routerAddress, chain)
  return route
}

export async function buildKyberRoute({
  chain,
  routeSummary,
  account,
  slippageBps,
  deadline,
  signal,
}: {
  chain: AppChain
  routeSummary: KyberRouteSummary
  account: Address
  slippageBps: number
  deadline: bigint
  signal?: AbortSignal
}): Promise<KyberBuiltRoute> {
  const built = await kyberRequest<KyberBuiltRoute>(`${baseUrl(chain)}/route/build`, {
    method: 'POST',
    signal,
    body: JSON.stringify({
      routeSummary,
      sender: account,
      recipient: account,
      slippageTolerance: slippageBps,
      deadline: Number(deadline),
      ...(PROJECT_CONFIG.kyberswap?.clientId ? { source: PROJECT_CONFIG.kyberswap.clientId } : {}),
    }),
  })

  assertAllowedKyberRouter(built.routerAddress, chain)
  return built
}
