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

export function approveCheckedRedirects(rows, selectedUrls, destinationKey, isKnownDestination, approvedAt) {
  const selected = new Set(selectedUrls)
  let approvedCount = 0
  const nextRows = rows.map((row) => {
    const destination = row.proposedDestination || row.destination
    const checkMatchesDestination = row.httpCheck?.url &&
      destinationKey(row.httpCheck.url) === destinationKey(destination)
    if (
      !selected.has(row.oldUrl) ||
      row.status === 'approved' ||
      !destination ||
      !isKnownDestination(destination) ||
      row.httpCheck?.status !== 200 ||
      row.httpCheck?.result !== 'ok' ||
      !checkMatchesDestination
    ) return row

    approvedCount += 1
    return {
      ...row,
      destination,
      proposedDestination: '',
      proposalReason: '',
      proposalScore: null,
      status: 'approved',
      approvedAt,
    }
  })

  return { rows: nextRows, approvedCount }
}
