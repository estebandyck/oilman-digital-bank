export function DerrickMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="12" fill="#16130e" />
      <path d="M32 8 L38 28 H26 Z" fill="#d4b15a" />
      <path d="M22 30 H42 L46 54 H18 Z" fill="none" stroke="#d4b15a" strokeWidth="3" />
      <path d="M26 38 H38 M24 46 H40" stroke="#d4b15a" strokeWidth="2.5" />
      <rect x="14" y="54" width="36" height="4" rx="1" fill="#c9842a" />
    </svg>
  )
}

export function BrandLockup({ subtitle }: { subtitle?: string }) {
  return (
    <div className="brand">
      <DerrickMark className="brand-mark" />
      <div>
        <div className="brand-kicker">The Oilman Game</div>
        <div className="brand-title">Digital Bank & Score Pad</div>
        {subtitle ? <div className="muted">{subtitle}</div> : null}
      </div>
    </div>
  )
}
