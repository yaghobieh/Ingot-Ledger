/** The Ingot Ledger logo, concept C "Open ledger": an open book in blue with a small gold ingot underneath, on a white rounded tile. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Ingot Ledger">
      <rect width="100" height="100" rx="24" fill="#FFFFFF" stroke="#E5E5EA" strokeWidth="2" />
      <polygon points="20,30 48,36 48,72 20,66" fill="#3D6BFF" />
      <polygon points="52,36 80,30 80,66 52,72" fill="#9DB4FF" />
      <polygon points="43,82 57,82 54,76 46,76" fill="#E0A458" />
    </svg>
  );
}
