import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import adonisjs from '@adonisjs/vite/client'

export default defineConfig({
  plugins: [
    react(),
    adonisjs({
      entryPoints: ['inertia/app.tsx', 'inertia/offline/main.tsx'],
      reload: ['resources/views/**/*.edge'],
    }),
  ],

  /**
   * Define aliases for importing modules from
   * your frontend code
   */
  resolve: {
    alias: {
      '~/': `${import.meta.dirname}/inertia/`,
      '@shared/': `${import.meta.dirname}/shared/`,
      '@generated': `${import.meta.dirname}/.adonisjs/client/`,
    },
  },

  build: {
    rolldownOptions: {
      output: {
        advancedChunks: {
          minSize: 20_000,
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: (id) => {
                const match = id.match(/node_modules[\\/]antd[\\/](?:es|lib)[\\/]([^\\/]+)/)
                return match ? `antd-${match[1]}` : null
              },
              test: /node_modules[\\/]antd[\\/]/,
            },
            {
              name: (id) => {
                const match = id.match(/node_modules[\\/](?:@rc-component[\\/])?([^\\/]+)[\\/]/)
                return match ? `rc-${match[1]}` : null
              },
              test: /node_modules[\\/](rc-|@rc-component)[\\/]/,
            },
            {
              name: 'ant-design',
              test: /node_modules[\\/]@ant-design[\\/]/,
            },
            {
              name: 'data',
              test: /node_modules[\\/](@tanstack|@tuyau|axios)[\\/]/,
            },
          ],
        },
      },
    },
  },

  server: {
    watch: {
      ignored: ['**/storage/**', '**/tmp/**'],
    },
  },
})
