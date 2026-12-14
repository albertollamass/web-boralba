function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, stableValue(value[key])]),
    )
  }
  return value
}

export async function saveAndVerifyRedirectRows(rows, write, read) {
  await write(rows)
  const savedRows = await read()
  if (JSON.stringify(stableValue(savedRows)) !== JSON.stringify(stableValue(rows))) {
    throw new Error('Firebase no devolvió las redirecciones recién guardadas.')
  }
  return savedRows
}

export function createRedirectPersistenceQueue() {
  let tail = Promise.resolve()

  return (write, isCurrent = () => true) => {
    const operation = tail.catch(() => {}).then(async () => {
      if (!isCurrent()) return { saved: false, skipped: true }
      const value = await write()
      return { saved: true, skipped: false, value }
    })
    tail = operation.catch(() => {})
    return operation
  }
}
