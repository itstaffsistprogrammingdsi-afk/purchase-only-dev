import app from '@adonisjs/core/services/app'
import { Edge } from 'edge.js'
import { chromium } from 'playwright'

type Options = {
  displayHeaderFooter?: boolean
  footerTemplate?: string
  format?: string
  headerTemplate?: string
  height?: string | number
  landscape?: boolean
  margin?: {
    top?: string | number
    right?: string | number
    bottom?: string | number
    left?: string | number
  }
  outline?: boolean
  pageRanges?: string
  path?: string
  preferCSSPageSize?: boolean
  printBackground?: boolean
  scale?: number
  tagged?: boolean
  width?: string | number
}

export class PdfRenderError extends Error {
  public expose = true

  constructor(
    message: string,
    public status: number = 503
  ) {
    super(message)
  }
}

export default class PdfService {
  private static renderer: Edge | null = null

  static async render(templatePath: string, state: Record<string, unknown>, options?: Options) {
    let html: string
    try {
      html = await this.getRenderer().render(templatePath, state)
    } catch {
      throw new PdfRenderError('Template PDF marking code gagal dirender.')
    }

    let browser: Awaited<ReturnType<typeof chromium.launch>>
    try {
      // Use the full Chromium build; the optional headless shell is not
      // installed by every environment.
      browser = await chromium.launch({ channel: 'chromium' })
    } catch {
      throw new PdfRenderError(
        'PDF renderer tidak tersedia. Jalankan "npx playwright install chromium" di server.'
      )
    }

    try {
      const page = await browser.newPage()
      await page.setContent(html, { waitUntil: 'load' })

      return await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: {
          top: '12mm',
          right: '12mm',
          bottom: '12mm',
          left: '12mm',
        },
        ...options,
      })
    } catch {
      throw new PdfRenderError('PDF marking code gagal dibuat.')
    } finally {
      await browser.close()
    }
  }

  private static getRenderer() {
    if (!this.renderer) {
      this.renderer = Edge.create()
      this.renderer.mount(app.makePath('resources/views'))
    }

    return this.renderer
  }
}
