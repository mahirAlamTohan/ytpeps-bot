/**
 * The app's only loading indicator: a ring that inherits the current text colour
 * (`border-t-transparent` leaves one gap, `animate-spin` closes it).
 *
 * Purely decorative by default — the surrounding button or region already says
 * what is happening, so a screen reader is told once, not twice.
 */
export function Spinner({ size = 13, label, className = '' }: { size?: number; label?: string; className?: string }) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`inline-block shrink-0 animate-spin rounded-full border-[1.5px] border-current border-t-transparent ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
