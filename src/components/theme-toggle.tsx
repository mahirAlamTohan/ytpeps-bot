'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const KEY = 'pilljot.theme';

export function ThemeToggle() {
  const [dark, setDark] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem(KEY) ?? localStorage.getItem('ytpeps.theme');
    const next = stored ? stored === 'dark' : true;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
  }, []);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={() => {
            const next = !dark;
            setDark(next);
            localStorage.setItem(KEY, next ? 'dark' : 'light');
            document.documentElement.classList.toggle('dark', next);
          }}
          className="grid size-8 place-items-center rounded-md border border-base-300 text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
        >
          {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{dark ? 'Light theme' : 'Dark theme'}</TooltipContent>
    </Tooltip>
  );
}
