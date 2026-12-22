import React from 'react';
import { Link as ScrollLink } from 'react-scroll';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useLanguage } from '../utils/LanguageContext';

const PAGE_ROUTES = {
  home: '/',
  spotlight: '/about-me',
  page: '/page',
  contact: '/contact'
};

const NavBarItem = ({ menu, classprops, homepage, onNavigate }) => {
  const { t } = useLanguage();
  const { pathname } = useRouter();
  // Off the homepage, sections that have their own page link there instead of
  // to a homepage anchor (Articles used to land on /#page).
  const fullPath = PAGE_ROUTES[menu.path] || `/#${menu.path}`;
  // pathname is the route pattern (/blog/[blog]); unlike asPath it is the
  // same on the server and the client, so the active state hydrates cleanly.
  const isCurrent =
    !homepage &&
    menu.path !== 'home' &&
    Boolean(PAGE_ROUTES[menu.path]) &&
    (pathname === fullPath ||
      pathname.startsWith(`${fullPath}/`) ||
      (menu.path === 'page' && /^\/(blog|tag)(\/|$)/.test(pathname)));
  const localizedTitle = t(
    `nav.${menu.path === 'about-me' ? 'about' : menu.path === 'page' ? 'articles' : menu.path}`,
    menu.title
  );
  const linkClasses =
    `flex min-h-11 w-full items-center rounded-md px-1.5 py-2 lg:px-2 2xl:px-3 transition-colors duration-200
    hover:bg-green-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700
    dark:hover:bg-slate-900 dark:hover:text-orange-400 ${classprops || ''}`.trim();

  return (
    <li className='w-full list-none md:w-auto'>
      {homepage ? (
        <ScrollLink
          activeClass='bg-green-700 text-white dark:bg-green-600 dark:text-white'
          to={menu.path}
          spy
          smooth
          offset={-100}
          duration={500}
          role='link'
          tabIndex={0}
          onClick={onNavigate}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.currentTarget.click();
            }
          }}
          className={`${linkClasses} cursor-pointer whitespace-nowrap`}
        >
          {localizedTitle}
        </ScrollLink>
      ) : (
        <Link
          href={fullPath}
          onClick={onNavigate}
          aria-current={isCurrent ? 'page' : undefined}
          className={`${linkClasses} whitespace-nowrap ${isCurrent ? 'font-semibold text-green-800 underline decoration-2 underline-offset-8 dark:text-green-300' : ''}`}
        >
          {localizedTitle}
        </Link>
      )}
    </li>
  );
};
export default NavBarItem;
