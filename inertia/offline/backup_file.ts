import { Capacitor, registerPlugin } from '@capacitor/core'

type BackupFileResult = {
  fileName?: string
  uri?: string
  size?: number
}

type BackupFilePluginShape = {
  saveBackup(options: {
    fileName: string
    content: string
    mimeType: string
  }): Promise<BackupFileResult>
}

const BackupFile = registerPlugin<BackupFilePluginShape>('BackupFile')

export async function saveBackupFile(fileName: string, content: string) {
  const bytes = new TextEncoder().encode(content).length
  const nativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'

  if (nativeAndroid) {
    let result: BackupFileResult
    try {
      result = await BackupFile.saveBackup({
        fileName,
        content,
        mimeType: 'application/json',
      })
    } catch (error) {
      const message =
        error && typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message ?? '')
          : ''
      throw new Error(message || 'Backup gagal disimpan ke folder Download perangkat.')
    }
    return { fileName: result.fileName ?? fileName, bytes }
  }

  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000)
  return { fileName, bytes }
}
