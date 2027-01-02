import { existsSync } from 'node:fs'
import type { NextConfig } from 'next'

// The website and the camera service share one .env in the project folder. Online, the host sets the values.
if (existsSync('../.env')) process.loadEnvFile('../.env')

const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  // Read from disk while the site runs, so a serverless host must copy them in.
  outputFileTracingIncludes: { '/**': ['./public/geo/**'] },
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }, // no other site may show this one inside itself
      ],
    },
  ],
  turbopack: {
    root: process.cwd(), // there is a stray package-lock.json in the home folder
    rules: { '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' } },
  },
}

export default nextConfig
