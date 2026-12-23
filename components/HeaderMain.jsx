import React, { useEffect, useRef } from 'react';

import Navbar from './Navbar';
import Logo from './Logo';
import useScrollDirection from '../utils/useScrollDirection';

// The site header stays at the top of the screen. On reading pages it slips
// away while the reader scrolls down through the text and comes back as soon
// as they scroll up; the homepage keeps it in place for its section nav.
// Its visible height is published as --site-header-offset so other sticky
// chrome (the article contents bar) can sit right under it.
const HeaderMain = ({ homepage = false }) => {
  const ref = useRef(null);
  const { direction, y } = useScrollDirection();
  const hidden = !homepage && direction === 'down' && y > 160;

  useEffect(() => {
    const root = document.documentElement;
    const height = ref.current?.offsetHeight || 0;
    root.style.setProperty('--site-header-offset', hidden ? '0px' : `${height}px`);
  }, [hidden]);

  useEffect(() => () => document.documentElement.style.removeProperty('--site-header-offset'), []);

  // Pages mark their content with #main-content; elsewhere, skip to whatever
  // follows the header.
  const skipToContent = (event) => {
    const target = document.getElementById('main-content') || ref.current?.nextElementSibling;
    if (!target) return;
    event.preventDefault();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    target.scrollIntoView();
  };

  return (
    <>
      <a
        href='#main-content'
        onClick={skipToContent}
        className='fixed left-3 top-3 z-[90] -translate-y-[200%] rounded-md bg-green-800 px-4 py-3 font-Monda text-sm font-semibold text-white transition-transform focus:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white'
      >
        Skip to content
      </a>
      <header
        ref={ref}
        className={`sticky top-0 z-50 w-full border-b border-slate-200/80 bg-slate-100/95 shadow-sm backdrop-blur transition-transform duration-300 ease-out motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-800/95 prose-a:text-gray-800 dark:prose-a:text-gray-300 ${
          hidden ? '-translate-y-full focus-within:translate-y-0' : 'translate-y-0'
        }`}
      >
        <div className='mx-auto grid min-h-16 w-full max-w-[1048px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 md:grid-cols-1 md:grid-rows-[4.25rem_auto] md:gap-0 md:pb-2 lg:flex lg:min-h-[4.5rem] lg:items-center lg:justify-between lg:gap-6 lg:px-8 lg:pb-0'>
          <div className='min-w-0 shrink-0 self-center md:col-span-full lg:col-span-1'>
            <Logo />
          </div>
          <Navbar
            homepage={homepage}
            classprops='font-Monda text-sm font-medium md:col-span-full md:w-full md:border-t md:border-slate-300 md:pt-2 lg:col-span-1 lg:w-auto lg:border-t-0 lg:pt-0 lg:text-sm dark:md:border-slate-700'
          />
        </div>
      </header>
    </>
  );
};

export default HeaderMain;
