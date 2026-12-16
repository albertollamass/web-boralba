export function checkDestinationForRow(row, preferProposal = false) {
  return preferProposal
    ? row?.proposedDestination || row?.destination || ''
    : row?.destination || row?.proposedDestination || ''
}

export function applyRedirectSuggestions(rows, findMatches) {
  return rows.map((row) => {
    if (row.status === 'approved' || row.status === 'rejected' || row.destination || row.proposedDestination) return row

    const match = findMatches(row.oldUrl)
    if (row.status === 'missing') {
      return match.safe && row.proposedDestination !== match.best.path
        ? {
            ...row,
            proposedDestination: match.best.path,
            proposalReason: match.best.reason,
            proposalScore: match.best.score,
          }
        : row
    }

    if (!match.best) {
      return row.status === 'pending' && !row.suggestedDestination
        ? row
        : { ...row, destination: '', status: 'pending' }
    }

    if (
      !match.safe &&
      row.status === 'review' &&
      row.suggestedDestination === match.best.path &&
      row.matchReason === match.best.reason &&
      row.matchScore === match.best.score
    ) return row

    return match.safe
      ? { ...row, destination: match.best.path, matchReason: match.best.reason, matchScore: match.best.score, status: 'safe' }
      : { ...row, destination: '', suggestedDestination: match.best.path, matchReason: match.best.reason, matchScore: match.best.score, status: 'review' }
  })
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
      (row.investigation && row.targetRelevant !== true) ||
      (row.investigation?.classification === 'Equivalencia técnica justificada' &&
        row.technicalComparison?.equivalent !== true) ||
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
