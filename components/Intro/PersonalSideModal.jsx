import React, { Fragment, useRef } from 'react';
import Link from 'next/link';
import { Dialog, Transition } from '@headlessui/react';
import { FaXmark } from 'react-icons/fa6';
import PersonalSide from './PersonalSide';
import { useLanguage } from '../../utils/LanguageContext';

// The full "Life Beyond the Screen" section from /about-me, shown over the home page.
export default function PersonalSideModal({ isOpen, onClose }) {
  const { t } = useLanguage();
  const closeRef = useRef(null);

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as='div' className='relative z-[110]' onClose={onClose} initialFocus={closeRef}>
        <Transition.Child
          as={Fragment}
          enter='ease-out duration-300 motion-reduce:duration-0'
          enterFrom='opacity-0'
          enterTo='opacity-100'
          leave='ease-in duration-200 motion-reduce:duration-0'
          leaveFrom='opacity-100'
          leaveTo='opacity-0'
        >
          <div className='fixed inset-0 bg-slate-950/75 backdrop-blur-md' />
        </Transition.Child>

        <div className='fixed inset-0 overflow-y-auto'>
          <div className='flex min-h-full items-start justify-center p-3 sm:p-6 lg:p-8'>
            <Transition.Child
              as={Fragment}
              enter='ease-out duration-300 motion-reduce:duration-0'
              enterFrom='opacity-0 scale-95'
              enterTo='opacity-100 scale-100'
              leave='ease-in duration-200 motion-reduce:duration-0'
              leaveFrom='opacity-100 scale-100'
              leaveTo='opacity-0 scale-95'
            >
              <Dialog.Panel className='relative w-full max-w-5xl rounded-2xl bg-white text-slate-900 shadow-2xl dark:bg-slate-900 dark:text-white sm:rounded-3xl'>
                <div className='sticky top-0 z-20 flex h-0 justify-end'>
                  <button
                    ref={closeRef}
                    type='button'
                    onClick={onClose}
                    aria-label={t('aboutStrip.close', 'Close')}
                    className='m-3 flex size-11 shrink-0 items-center justify-center rounded-full bg-slate-950/70 text-white shadow-lg backdrop-blur-sm transition-colors hover:bg-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:m-4'
                  >
                    <FaXmark aria-hidden='true' className='text-lg' />
                  </button>
                </div>

                <PersonalSide padding='pt-3 pb-2 sm:pt-6 sm:pb-4' Heading={Dialog.Title} />

                <div className='flex justify-center border-t border-slate-200 px-4 py-5 dark:border-slate-800'>
                  <Link
                    href='/about-me'
                    className='inline-flex min-h-11 items-center justify-center rounded-lg border border-green-700 bg-transparent px-6 py-3 font-Monda text-sm font-bold text-green-800 transition hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:border-green-500 dark:text-green-300 dark:hover:bg-green-950/40 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-slate-900'
                  >
                    {t('aboutStrip.fullAbout', 'Open the full About page')}
                  </Link>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
