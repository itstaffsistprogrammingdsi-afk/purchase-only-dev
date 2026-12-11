import { test } from '@japa/runner'
import PdfService, { PdfRenderError } from '#services/pdf_service'

test.group('PDF renderer errors', () => {
  test('wraps template failures in a clear service error', async ({ assert }) => {
    const error = await PdfService.render('pdf/does_not_exist', {}).catch((failure) => failure)

    assert.instanceOf(error, PdfRenderError)
    assert.equal(error.status, 503)
    assert.isTrue(error.expose)
    assert.include(error.message, 'PDF')
  })
})
