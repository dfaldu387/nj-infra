/** N J mark, shared by the group and N J INFRA: an N and a J cut from structural sections. */
export function LogoMark({ size = 40, onDark = true }: { size?: number; onDark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <rect width="48" height="48" fill={onDark ? 'rgb(255 255 255 / 0.08)' : '#142A43'} />
      <path d="M9 38V10h6l10 16V10h6v28h-6L15 22v16z" fill="#fff" /><path d="M34 10h6v20c0 5-3 8-8 8h-1v-5.400c2 0 3-.9 3-3z" fill="#F2A541" />
    </svg>
  )
}
export function Logo({ onDark = true, name = 'N J INFRA', sub = 'PVT. LTD.' }: { onDark?: boolean; name?: string; sub?: string }) {
  return (
    <span className="flex items-center gap-3">
      <LogoMark onDark={onDark} />
      <span className="leading-none">
        <span className={`block font-display text-[17px] font-extrabold tracking-[0.02em] whitespace-nowrap ${onDark ? 'text-white' : 'text-navy'}`}>{name}</span>
        <span className={`mt-1 block text-[10.5px] font-semibold tracking-[0.14em] whitespace-nowrap ${onDark ? 'text-white/60' : 'text-muted'}`}>{sub}</span>
      </span>
    </span>
  )
}
