export type DestinationOptionLike = {
  name?: string | null
  code?: string | null
  type?: string | null
}

function destinationText(row: DestinationOptionLike) {
  return `${row.name ?? ''} ${row.code ?? ''}`.toLocaleLowerCase('id')
}

/**
 * Semua pembelian diarahkan otomatis ke gudang impor. Bila master belum
 * memiliki nama/kode gudang impor, pakai gudang utama lalu opsi pertama.
 */
export function pickDefaultWarehouse<T extends DestinationOptionLike>(
  warehouses: T[]
): T | undefined {
  const importMatch = warehouses.find((row) =>
    /gudang\s*(impor|import)|(^|\s)(gi|gdi)(\s|$)|^gdi$|^gi$/i.test(destinationText(row))
  )
  return (
    importMatch ??
    warehouses.find((row) => String(row.type ?? '').toLowerCase() === 'main') ??
    warehouses[0]
  )
}

/**
 * Divisi tujuan tidak lagi dipilih di form. Pilih divisi yang namanya
 * menandakan gudang/import bila ada, kalau tidak ambil opsi pertama.
 */
export function pickDefaultDivision<T extends DestinationOptionLike>(
  divisions: T[]
): T | undefined {
  return (
    divisions.find((row) => /gudang|impor|import|umum/i.test(destinationText(row))) ?? divisions[0]
  )
}
