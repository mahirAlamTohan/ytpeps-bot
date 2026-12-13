import Link from 'next/link';
import { IconArrowUpRight } from '@tabler/icons-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function KpiTile({
  value,
  label,
  hint,
  icon: Icon,
  href,
  target,
  delta,
}: {
  value: string | number;
  label: string;
  hint: string;
  icon: React.ComponentType<{ size?: number; stroke?: number; className?: string }>;
  href?: string;
  target?: string;
  delta?: number;
}) {
  const body = (
    <div className="group flex flex-col gap-3 rounded-xl border border-base-300 bg-base-200 p-4 transition-colors hover:border-primary-400/60">
      <div className="flex items-start justify-between">
        <span className="text-front-300">
          <Icon size={16} stroke={1.75} />
        </span>
        {delta && delta > 0 ? (
          <span className="tabular animate-[pop-in_160ms_ease-out] rounded-full border border-success/40 bg-success/10 px-1.5 py-0.5 text-[10px] leading-none text-success">
            +{delta} today
          </span>
        ) : href ? (
          <IconArrowUpRight size={14} className="text-front-300 opacity-0 transition-opacity group-hover:opacity-100" />
        ) : null}
      </div>
      <div>
        <p className="tabular text-[28px] leading-none tracking-tight">{value}</p>
        <p className="mt-2 text-[12px] text-front-200">{label}</p>
      </div>
    </div>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {href ? (
          <Link target={target} href={href}>
            {body}
          </Link>
        ) : (
          body
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom">{hint}</TooltipContent>
    </Tooltip>
  );
}
