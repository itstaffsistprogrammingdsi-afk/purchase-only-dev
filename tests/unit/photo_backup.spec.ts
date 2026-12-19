import { test } from '@japa/runner'
import {
  backfillPhotoBackups,
  ensurePhotoBackup,
  externalPhotoFileName,
  photoBackupMetaKey,
  sha256HexBytes,
  summarizePhotoBackups,
  verifyPhotoBackup,
  verifyPhotoBackups,
  type NativeSaveResult,
  type NativeVerifyResult,
  type PhotoBackupAdapter,
  type PhotoBackupDeps,
  type StoredPhotoLike,
} from '../../shared/photo_backup.js'

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
])

type FakeFile = { uri: string; bytes: Uint8Array; sha256: string }

function createHarness() {
  const photos = new Map<string, StoredPhotoLike>()
  const meta = new Map<string, unknown>()
  const files = new Map<string, FakeFile>()
  let saveCalls = 0
  let failSave: Error | null = null
  let corruptNextSave: NativeSaveResult | null = null

  async function digest(bytes: Uint8Array) {
    return sha256HexBytes(bytes)
  }

  async function makePhoto(id: string, bytes = JPEG_BYTES) {
    const blob = new Blob([bytes], { type: 'image/jpeg' })
    const sha = await digest(bytes)
    const photo: StoredPhotoLike = { id, sha256: sha, size: bytes.length, blob }
    photos.set(id, photo)
    return photo
  }

  const adapter: PhotoBackupAdapter = {
    isNative: true,
    async savePhoto(input) {
      if (!input.fileName.startsWith('pembelian-')) throw new Error('nama tidak valid')
      saveCalls += 1
      if (failSave) throw failSave
      const bytes = new Uint8Array(Buffer.from(input.base64, 'base64'))
      const sha256 = await digest(bytes)
      if (sha256 !== input.expectedSha256) throw new Error('hash sumber berubah')
      const uri = `content://media/external/images/media/${input.fileName}`
      files.set(input.fileName, { uri, bytes, sha256 })
      if (corruptNextSave) {
        const result = corruptNextSave
        corruptNextSave = null
        return result
      }
      return {
        uri,
        displayName: input.fileName,
        collection: 'Pictures/Pembelian Lapangan',
        size: bytes.length,
        sha256,
        canDecode: true,
      }
    },
    async verifyPhoto(input): Promise<NativeVerifyResult> {
      const entry = [...files.values()].find((file) => file.uri === input.uri)
      if (!entry) return { exists: false, canDecode: false, error: 'missing' }
      const sha256 = await digest(entry.bytes)
      return { exists: true, canDecode: true, size: entry.bytes.length, sha256 }
    },
    async findPhoto(input): Promise<NativeVerifyResult> {
      const entry = files.get(input.fileName)
      if (!entry) return { exists: false, canDecode: false }
      const sha256 = await digest(entry.bytes)
      return {
        exists: true,
        canDecode: true,
        size: entry.bytes.length,
        sha256,
        uri: entry.uri,
      }
    },
  }

  const deps: PhotoBackupDeps = {
    readPhoto: async (id) => photos.get(id),
    getMeta: async <T>(key: string) => meta.get(key) as T | undefined,
    setMeta: async (key, value) => {
      meta.set(key, value)
    },
    adapter,
    now: () => 1_700_000_000_000,
  }

  return {
    photos,
    meta,
    files,
    adapter,
    deps,
    makePhoto,
    get saveCalls() {
      return saveCalls
    },
    setFailSave(error: Error | null) {
      failSave = error
    },
    setCorruptNextSave(result: NativeSaveResult | null) {
      corruptNextSave = result
    },
  }
}

test.group('Photo backup core', () => {
  test('marks safe only after database and external copy both read back valid', async ({
    assert,
  }) => {
    const harness = createHarness()
    const photo = await harness.makePhoto('photo-1')

    const before = await verifyPhotoBackup(photo.id, harness.deps)
    assert.equal(before.status, 'incomplete')
    assert.isTrue(before.dbOk)
    assert.isFalse(before.externalOk)
    assert.isTrue(before.needsBackup)

    const saved = await ensurePhotoBackup(photo.id, harness.deps)
    assert.equal(saved.status, 'verified')
    assert.isTrue(saved.needsBackup === false)
    assert.equal(saved.collection, 'Pictures/Pembelian Lapangan')
    assert.equal(harness.files.size, 1)
    const meta = harness.meta.get(photoBackupMetaKey(photo.id)) as { state: string; uri: string }
    assert.equal(meta.state, 'verified')
    assert.match(meta.uri, /pembelian-photo-1\.jpg$/)
    assert.equal([...harness.files.keys()][0], externalPhotoFileName(photo.id, 'jpeg'))
  })

  test('fresh capture path writes once and verifies database reread', async ({ assert }) => {
    const harness = createHarness()
    const photo = await harness.makePhoto('photo-fresh')

    const status = await ensurePhotoBackup(photo.id, harness.deps, { fresh: true })
    assert.equal(status.status, 'verified')
    assert.isTrue(status.dbOk)
    assert.isTrue(status.externalOk)
    assert.equal(harness.saveCalls, 1)
    assert.equal(harness.files.size, 1)
    assert.isDefined(harness.photos.get(photo.id)?.blob)
  })

  test('keeps local blob and reports incomplete when writing external copy fails', async ({
    assert,
  }) => {
    const harness = createHarness()
    const photo = await harness.makePhoto('photo-fail')
    harness.setFailSave(new Error('ruang penyimpanan penuh'))

    const failed = await ensurePhotoBackup(photo.id, harness.deps)
    assert.equal(failed.status, 'incomplete')
    assert.isTrue(failed.dbOk)
    assert.isTrue(failed.needsBackup)
    assert.include(failed.reason ?? '', 'ruang penyimpanan penuh')
    assert.isDefined(harness.photos.get(photo.id)?.blob)
    assert.equal(harness.files.size, 0)

    harness.setFailSave(null)
    const retry = await ensurePhotoBackup(photo.id, harness.deps)
    assert.equal(retry.status, 'verified')
    assert.equal(harness.files.size, 1)
  })

  test('retry is idempotent and adopts an existing valid file after a crash', async ({
    assert,
  }) => {
    const harness = createHarness()
    const photo = await harness.makePhoto('photo-retry')

    const first = await ensurePhotoBackup(photo.id, harness.deps)
    assert.equal(first.status, 'verified')
    const callsAfterFirst = harness.saveCalls

    const again = await ensurePhotoBackup(photo.id, harness.deps)
    assert.equal(again.status, 'verified')
    assert.equal(harness.saveCalls, callsAfterFirst)
    assert.equal(harness.files.size, 1)

    // Simulate process killed after MediaStore write but before local meta saved.
    harness.meta.clear()
    const recovered = await verifyPhotoBackup(photo.id, harness.deps)
    assert.equal(recovered.status, 'verified')
    assert.equal(harness.saveCalls, callsAfterFirst)
    assert.equal(harness.files.size, 1)
    const meta = harness.meta.get(photoBackupMetaKey(photo.id)) as { state: string; uri: string }
    assert.equal(meta.state, 'verified')
    assert.include(meta.uri, 'pembelian-photo-retry.jpg')
  })

  test('deleting the gallery file flips status back to needing backup', async ({ assert }) => {
    const harness = createHarness()
    const photo = await harness.makePhoto('photo-deleted')
    const saved = await ensurePhotoBackup(photo.id, harness.deps)
    assert.equal(saved.status, 'verified')

    harness.files.clear()
    const afterDelete = await verifyPhotoBackup(photo.id, harness.deps)
    assert.equal(afterDelete.status, 'incomplete')
    assert.isTrue(afterDelete.dbOk)
    assert.isFalse(afterDelete.externalOk)
    assert.isTrue(afterDelete.needsBackup)

    const replaced = await ensurePhotoBackup(photo.id, harness.deps)
    assert.equal(replaced.status, 'verified')
    assert.equal(harness.files.size, 1)
  })

  test('rejects corrupted local metadata or mismatched external bytes', async ({ assert }) => {
    const harness = createHarness()
    const photo = await harness.makePhoto('photo-hash')

    assert.isDefined(photo.sha256)
    harness.photos.set(photo.id, { ...photo, sha256: '0'.repeat(64) })
    const badDb = await verifyPhotoBackup(photo.id, harness.deps)
    assert.equal(badDb.status, 'incomplete')
    assert.isFalse(badDb.dbOk)
    assert.isFalse(badDb.needsBackup)

    const good = await harness.makePhoto('photo-good')
    harness.setCorruptNextSave({
      uri: 'content://media/external/images/media/pembelian-photo-good.jpg',
      displayName: 'pembelian-photo-good.jpg',
      collection: 'Pictures/Pembelian Lapangan',
      size: JPEG_BYTES.length,
      sha256: 'f'.repeat(64),
      canDecode: true,
    })
    const corrupt = await ensurePhotoBackup(good.id, harness.deps)
    assert.equal(corrupt.status, 'incomplete')
    assert.isTrue(corrupt.needsBackup)
    assert.isDefined(harness.photos.get(good.id)?.blob)
  })

  test('web PWA never claims a verified external copy', async ({ assert }) => {
    const harness = createHarness()
    const photo = await harness.makePhoto('photo-web')
    const webDeps = {
      ...harness.deps,
      adapter: { ...harness.adapter, isNative: false },
    }

    const status = await verifyPhotoBackup(photo.id, webDeps)
    assert.equal(status.status, 'local-only')
    assert.isTrue(status.dbOk)
    assert.isFalse(status.externalOk)
    assert.isFalse(status.needsBackup)
    assert.include(status.reason ?? '', 'tidak dapat diverifikasi')
  })

  test('backfill verifies every legacy photo without deleting the local blob', async ({
    assert,
  }) => {
    const harness = createHarness()
    const ids = ['legacy-1', 'legacy-2', 'legacy-3']
    await harness.makePhoto('legacy-1', JPEG_BYTES)
    await harness.makePhoto('legacy-2', PNG_BYTES)
    await harness.makePhoto('legacy-3', JPEG_BYTES)

    const progress: number[] = []
    const results = await backfillPhotoBackups(ids, harness.deps, (event) =>
      progress.push(event.current)
    )
    assert.deepEqual(
      results.map((row) => row.status),
      ['verified', 'verified', 'verified']
    )
    assert.deepEqual(progress, [1, 2, 3])
    assert.equal(harness.files.size, 3)
    assert.equal(harness.photos.size, 3)
    assert.isTrue([...harness.files.keys()].includes('pembelian-legacy-2.png'))

    const summary = summarizePhotoBackups(await verifyPhotoBackups(ids, harness.deps, 2))
    assert.equal(summary.verified, 3)
    assert.equal(summary.needsBackup, 0)
    assert.equal(summary.total, 3)
  })
})
