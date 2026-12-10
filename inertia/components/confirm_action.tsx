import { type ReactNode, useCallback } from 'react'
import { App, Button, type ButtonProps } from 'antd'

export type ConfirmOptions = {
  title: string
  description?: ReactNode
  okText?: string
  cancelText?: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
}

export function useConfirmAction() {
  const { modal } = App.useApp()

  return useCallback(
    (options: ConfirmOptions) => {
      modal.confirm({
        title: options.title,
        content: options.description,
        okText: options.okText ?? 'Lanjutkan',
        cancelText: options.cancelText ?? 'Batal',
        okButtonProps: { danger: options.danger },
        centered: true,
        className: 'confirm-dialog',
        onOk: options.onConfirm,
      })
    },
    [modal]
  )
}

export function ConfirmAction({
  title,
  description,
  okText,
  cancelText,
  danger,
  onConfirm,
  children,
  ...buttonProps
}: ConfirmOptions & ButtonProps & { children: ReactNode }) {
  const confirm = useConfirmAction()

  return (
    <Button
      {...buttonProps}
      danger={danger}
      onClick={() => confirm({ title, description, okText, cancelText, danger, onConfirm })}
    >
      {children}
    </Button>
  )
}
