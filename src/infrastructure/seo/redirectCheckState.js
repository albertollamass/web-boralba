export function checkDestinationForRow(row, preferProposal = false) {
  return preferProposal
    ? row?.proposedDestination || row?.destination || ''
    : row?.destination || row?.proposedDestination || ''
}

export function applyHttpCheckResults(rows, selectedUrls, results, destinationForRow, destinationKey) {
  const selected = new Set(selectedUrls)
  const byDestination = new Map(results.map((result) => [destinationKey(result.url), result]))

  return rows.map((row) => {
    if (!selected.has(row.oldUrl)) return row
    const destination = destinationForRow(row)
    const result = destination ? byDestination.get(destinationKey(destination)) : null
    return result ? { ...row, httpCheck: result } : row
  })
}
