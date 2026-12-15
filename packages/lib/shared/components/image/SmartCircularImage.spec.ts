import { describe, expect, it } from 'vitest'
import { canOptimizeImageSrc } from './SmartCircularImage'

describe('canOptimizeImageSrc', () => {
  it('allows local, data, blob, and configured non-GitHub CDN image URLs', () => {
    expect(canOptimizeImageSrc('/images/tokens/eth.png')).toBe(true)
    expect(canOptimizeImageSrc('data:image/png;base64,AAAA')).toBe(true)
    expect(canOptimizeImageSrc('blob:https://app.frontier.fi/123')).toBe(true)

    expect(canOptimizeImageSrc('https://assets.coingecko.com/coins/images/1/large/btc.png')).toBe(
      true
    )

    expect(
      canOptimizeImageSrc('https://coin-images.coingecko.com/coins/images/279/large/ethereum.png')
    ).toBe(true)

    expect(canOptimizeImageSrc('https://assets.smold.app/api/token/1/0x123/logo-128.png')).toBe(
      true
    )
  })

  it('allows raw.githubusercontent.com URLs only under /frontier-fi/ without query or custom port', () => {
    expect(
      canOptimizeImageSrc(
        'https://raw.githubusercontent.com/frontier-fi/metadata/main/tokens/images/foo.png'
      )
    ).toBe(true)

    expect(
      canOptimizeImageSrc(
        'https://raw.githubusercontent.com/frontier-fi/metadata/refs/heads/main/erc4626/icons/aave.png'
      )
    ).toBe(true)
  })

  it('rejects arbitrary GitHub repos, path traversal, queries, ports, subdomains, and non-HTTPS', () => {
    expect(
      canOptimizeImageSrc(
        'https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/github.svg'
      )
    ).toBe(false)

    expect(
      canOptimizeImageSrc(
        'https://raw.githubusercontent.com/frontier-fi/../simple-icons/github.svg'
      )
    ).toBe(false)

    expect(
      canOptimizeImageSrc(
        'https://raw.githubusercontent.com/frontier-fi/metadata/main/tokens/images/foo.png?foo=1'
      )
    ).toBe(false)

    expect(
      canOptimizeImageSrc(
        'https://raw.githubusercontent.com:8443/frontier-fi/metadata/main/tokens/images/foo.png'
      )
    ).toBe(false)

    expect(canOptimizeImageSrc('https://avatars.githubusercontent.com/u/1')).toBe(false)

    expect(
      canOptimizeImageSrc(
        'http://raw.githubusercontent.com/frontier-fi/metadata/main/tokens/images/foo.png'
      )
    ).toBe(false)
  })
})
