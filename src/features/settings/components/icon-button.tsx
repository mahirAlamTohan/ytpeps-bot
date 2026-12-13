'use client';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Small square icon action used by the account and address panels. */
export function IconButton({
  label,
  onClick,
  type = 'button',
  danger,
  children,
}: {
  label: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type={type}
          onClick={onClick}
          aria-label={label}
          className={`grid size-7 place-items-center rounded-md border border-base-300 text-front-300 transition-colors hover:text-front-100 ${
            danger ? 'hover:border-danger/50 hover:text-danger' : 'hover:border-primary-400'
          }`}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}
