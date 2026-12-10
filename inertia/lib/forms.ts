import type { FormInstance } from 'antd'

type ErrorInfo = {
  errorFields: { name: (string | number)[] }[]
}

/**
 * Scrolls the first invalid field into view and moves keyboard focus there, so
 * long purchase forms stay usable on a phone without hunting for the error.
 */
export function focusFirstError(form: FormInstance, info: ErrorInfo) {
  const first = info.errorFields[0]
  if (!first) return

  form.scrollToField(first.name, { behavior: 'smooth', block: 'center' })
  const instance = form.getFieldInstance(first.name) as { focus?: () => void } | undefined
  instance?.focus?.()
}
