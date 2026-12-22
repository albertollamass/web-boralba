const rotations = {
  right: 0,
  down: 90,
  left: 180,
  up: -90,
}

export default function ArrowIcon({ direction = 'right', className = '' }) {
  const isExternal = direction === 'up-right'

  return (
    <svg
      className={`arrow-icon${className ? ` ${className}` : ''}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ transform: isExternal ? 'rotate(-45deg)' : `rotate(${rotations[direction] ?? 0}deg)` }}
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  )
}
