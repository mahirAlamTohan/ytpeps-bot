'use client';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

type Size = 'sm' | 'md' | 'lg';

const SIZE: Record<Size, string> = {
  sm: 'size-8',
  md: 'size-9',
  lg: 'size-10',
};

const ICON: Record<Size, number> = { sm: 12, md: 13, lg: 15 };

/**
 * The one icon-only action button.
 *
 * Sizes are fixed (32 / 36 / 40 px) so nobody invents another square, every
 * button carries an aria-label, and destructive actions share the same hover
 * contract. Use `md` for row actions, `lg` for a standalone control.
 */
export function IconButton({
  label,
  onClick,
  type = 'button',
  danger,
  size = 'md',
  children,
}: {
  label: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  danger?: boolean;
  size?: Size;
  children?: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type={type}
          onClick={onClick}
          aria-label={label}
          className={`grid ${SIZE[size]} shrink-0 place-items-center rounded-md border border-base-300 text-front-300 transition-colors hover:text-front-100 ${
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

/** The icon size that pairs with a given button size. */
export const iconButtonIconSize = (size: Size = 'md') => ICON[size];
