import type { NextConfig } from 'next'

// Next.js設定：WASM対応とセキュリティヘッダーを含む
const nextConfig: NextConfig = {
  experimental: {
    // App Router安定化
  },
  webpack: (config, { isServer }) => {
    // WASMファイルの読み込みを有効化
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
    }
    // クライアント側でのみWASMを処理
    if (!isServer) {
      config.output.webassemblyModuleFilename = 'static/wasm/[modulehash].wasm'
    }
    return config
  },
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        {
          key: 'Cross-Origin-Opener-Policy',
          value: 'same-origin',
        },
        {
          key: 'Cross-Origin-Embedder-Policy',
          value: 'require-corp',
        },
      ],
    },
  ],
}

export default nextConfig
