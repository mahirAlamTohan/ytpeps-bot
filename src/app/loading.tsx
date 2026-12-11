import { Spinner } from '@/components/spinner';

/**
 * Route-level loading state: a ring, not a skeleton. The desk's data is local,
 * so a layout-shaped skeleton flashes for one frame and reads as a glitch.
 */
export default function Loading() {
  return (
    <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3">
      <Spinner size={26} className="text-primary-500" label="Loading" />
      <p className="text-[11px] uppercase tracking-[0.12em] text-front-300">loading</p>
    </div>
  );
}
