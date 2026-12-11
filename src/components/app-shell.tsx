'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  IconLayoutDashboard,
  IconReceipt2,
  IconSquarePlus,
  IconListDetails,
  IconClockPlay,
  IconBell,
  IconPill,
} from '@tabler/icons-react';
import { Settings2, Info } from 'lucide-react';
import { useLinkStatus } from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import { Spinner } from '@/components/spinner';
import { logoutAction } from '@/app/login/actions';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const NAV = [
  { href: '/', label: 'Dashboard', icon: IconLayoutDashboard },
  { href: '/orders', label: 'Orders', icon: IconReceipt2 },
  { href: '/orders/new', label: 'Make order', icon: IconSquarePlus },
  { href: '/logs', label: 'Logs', icon: IconListDetails },
  { href: '/crons', label: 'Crons', icon: IconClockPlay },
] as const;

/** The route-level loading files strand this app's Suspense boundary, so the
 *  spinner lives on the link that is actually pending. */
function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <Spinner size={11} className="ml-1 text-primary-500" /> : null;
}

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/';
  if (href === '/orders')
    return pathname === '/orders' || (pathname.startsWith('/orders/') && pathname !== '/orders/new');
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  demo,
  profileLabel,
  unread = 0,
  authEnabled = false,
}: {
  children: React.ReactNode;
  demo: boolean;
  profileLabel?: string | null;
  unread?: number;
  authEnabled?: boolean;
}) {
  const pathname = usePathname();

  // The gate itself has no chrome — no nav into pages it is protecting.
  if (pathname === '/login') return <>{children}</>;

  return (
    <TooltipProvider delayDuration={120}>
      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-40 border-b border-base-300 bg-base-100/95 backdrop-blur supports-[backdrop-filter]:bg-base-100/80">
          <div className="mx-auto flex h-14 w-full max-w-[1280px] items-center gap-3 px-4">
            {/* brand */}
            <Link href="/" className="flex items-center gap-2.5 pr-2">
              <span className="grid size-8 place-items-center rounded-md bg-primary-500 text-primary-foreground">
                <IconPill size={18} stroke={1.75} />
              </span>
              <span className="leading-none">
                <span className="block text-[15px] font-semibold tracking-tight">PillJot</span>
                <span className="mt-1 block text-[10px] uppercase tracking-[0.12em] text-front-300">Order desk</span>
              </span>
            </Link>

            {/* quick links */}
            <nav
              className="mx-auto hidden items-center gap-1 rounded-lg border border-base-300 bg-base-200 p-1 md:flex"
              aria-label="Primary"
            >
              {NAV.map((item) => {
                const active = isActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-[12px] transition-colors ${
                      active
                        ? 'bg-base-100 text-front-100 shadow-[inset_0_0_0_1px_var(--base-300)]'
                        : 'text-front-200 hover:bg-base-300/60 hover:text-front-100'
                    }`}
                  >
                    <Icon size={15} stroke={1.75} className={active ? 'text-primary-500' : 'text-front-300'} />
                    {item.label}
                    <LinkPending />
                  </Link>
                );
              })}
            </nav>

            {/* right cluster */}
            <div className="ml-auto flex items-center gap-2 md:ml-0">
              {demo ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="hidden items-center gap-1.5 rounded-md border border-info/40 bg-info-bg px-2 py-1 text-[10px] uppercase tracking-[0.1em] text-info sm:flex">
                      <Info className="size-3" /> demo
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-[240px]">
                    Quotes are computed locally. Nothing is sent to ytpeps.com and no order is created.
                  </TooltipContent>
                </Tooltip>
              ) : null}

              {profileLabel ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="hidden items-center gap-1.5 rounded-md border border-base-300 px-2 py-1 text-[11px] text-front-200 lg:flex">
                      <span className="size-1.5 rounded-full bg-success" />
                      {profileLabel}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Store profile used for the next order</TooltipContent>
                </Tooltip>
              ) : null}

              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/notifications"
                    aria-label={unread ? `${unread} unread events` : 'Notifications'}
                    className="relative grid size-8 place-items-center rounded-md border border-base-300 text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
                  >
                    <IconBell className="size-4" />
                    {unread > 0 ? (
                      <span className="tabular absolute -right-1 -top-1 min-w-[15px] rounded-full bg-primary-500 px-1 text-center text-[9px] leading-[15px] text-primary-foreground">
                        {unread > 9 ? '9+' : unread}
                      </span>
                    ) : null}
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {unread ? `${unread} unread event${unread === 1 ? '' : 's'}` : 'No new events'}
                </TooltipContent>
              </Tooltip>

              <ThemeToggle />

              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/settings"
                    aria-label="Settings"
                    aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
                    className={`grid size-8 place-items-center rounded-md border transition-colors ${
                      pathname.startsWith('/settings')
                        ? 'border-primary-400 text-primary-500'
                        : 'border-base-300 text-front-200 hover:border-primary-400 hover:text-front-100'
                    }`}
                  >
                    <Settings2 className="size-4" />
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="bottom">Profiles &amp; addresses</TooltipContent>
              </Tooltip>
            </div>
          </div>

          {/* mobile nav */}
          <nav
            className="flex items-center gap-1 overflow-x-auto border-t border-base-300 px-3 py-1.5 md:hidden"
            aria-label="Primary mobile"
          >
            {NAV.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] ${
                    active ? 'bg-base-300 text-front-100' : 'text-front-200'
                  }`}
                >
                  <Icon size={14} stroke={1.75} />
                  {item.label}
                  <LinkPending />
                </Link>
              );
            })}
          </nav>
        </header>

        <div className="flex flex-1 flex-col">{children}</div>

        <footer className="mx-auto mt-auto w-full max-w-[1280px] px-4 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-base-300 pt-3 text-[11px] text-front-300">
            <span>PillJot · order desk. Orders and payments stay on ytpeps.com.</span>
            <span className="flex items-center gap-3">
              {authEnabled ? (
                <form action={logoutAction}>
                  <button type="submit" className="underline-offset-2 hover:text-front-100 hover:underline">
                    sign out
                  </button>
                </form>
              ) : null}
              <span className="tabular">{demo ? 'demo mode' : 'live mode'}</span>
            </span>
          </div>
        </footer>
      </div>
    </TooltipProvider>
  );
}
