import { defineConfig } from '@adonisjs/static'

/**
 * Configuration options to tweak the static files middleware.
 * The complete set of options are documented on the
 * official documentation website.
 *
 * https://docs.adonisjs.com/guides/basics/static-file-server
 */
const staticServerConfig = defineConfig({
  /**
   * Enable or disable static file serving middleware.
   */
  enabled: true,

  /**
   * URL paths to look up in the "public" directory. Any other request
   * skips the filesystem and goes to your routes. Add the path of each
   * file or folder that you put in the "public" directory.
   */
  // /uploads is kept for legacy product photos. Purchase proof images are stored
  // outside public and served through /api/images/:id/file.
  prefixes: [
    '/assets',
    '/favicon.ico',
    '/favicon.svg',
    '/robots.txt',
    '/uploads',
    '/offline.webmanifest',
    '/offline-sw.js',
    '/offline-icon-192.png',
    '/offline-icon-512.png',
  ],

  /**
   * Generate ETag headers for client/proxy caching.
   */
  etag: true,

  /**
   * Include Last-Modified headers for conditional requests.
   */
  lastModified: true,

  /**
   * Policy for files starting with a dot.
   */
  dotFiles: 'ignore',
})

export default staticServerConfig
