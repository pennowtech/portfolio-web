import React from 'react';
import Link from 'next/link';
import LogoMark from './LogoMark';

const Logo = ({ position = 'header' }) => {
  const isFooter = position === 'footer';

  return (
    <Link
      href='/'
      aria-label='SinghBuildsTech — home'
      className={`not-prose inline-flex min-h-11 min-w-0 shrink items-center gap-1.5 sm:gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 ${
        isFooter ? 'focus-visible:ring-green-400' : 'focus-visible:ring-green-700 dark:focus-visible:ring-green-400'
      }`}
    >
      <LogoMark className='w-9 h-9 shrink-0 sm:w-10 sm:h-10 md:w-11 md:h-11' />
      <span className='flex min-w-0 flex-col'>
        <span
          className={`whitespace-nowrap font-Rajdhani text-lg font-bold leading-none tracking-tight sm:text-xl md:text-2xl ${
            isFooter ? 'text-white' : 'text-slate-900 dark:text-white'
          }`}
        >
          Singh<span className={isFooter ? 'text-green-400' : 'text-green-700 dark:text-green-400'}>BuildsTech</span>
        </span>
        <span
          className={`mt-1 hidden truncate whitespace-nowrap font-Monda text-xs font-semibold uppercase leading-none tracking-[0.06em] sm:block sm:tracking-[0.08em] ${
            isFooter ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Architecture grounded in engineering
        </span>
      </span>
    </Link>
  );
};

export default Logo;
