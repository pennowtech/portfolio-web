import React from 'react';
import Image from 'next/image';
import { Link as ScrollLink } from 'react-scroll';
import { useLanguage } from '../../utils/LanguageContext';

const AboutSection = ({ classProps = '' }) => {
  const { t } = useLanguage();

  const professionalFacts = [
    { value: '10+', label: t('aboutSection.fact1Label', 'Years') },
    { value: '6', label: t('aboutSection.fact2Label', 'Domains') },
    { value: '5', label: t('aboutSection.fact3Label', 'Languages') }
  ];

  return (
    <section aria-labelledby='profile-hero-title' className={`${classProps} relative isolate pb-10 md:pb-14`}>
      <div className='relative h-48 overflow-hidden md:h-60'>
        <div
          aria-hidden='true'
          className='absolute inset-0 bg-cover bg-center'
          style={{ backgroundImage: "url('/top-back-4.png')" }}
        >
          <div className='absolute inset-0 bg-gradient-to-b from-slate-950/45 to-slate-950/70' />
        </div>
        <div className='pointer-events-none absolute inset-x-0 bottom-0 h-14 overflow-hidden md:h-20'>
          <svg
            aria-hidden='true'
            className='absolute bottom-0 h-full w-full'
            xmlns='http://www.w3.org/2000/svg'
            preserveAspectRatio='none'
            viewBox='0 0 2560 100'
          >
            <polygon className='fill-current text-white dark:text-slate-950' points='2560 0 2560 100 0 100' />
          </svg>
        </div>
      </div>

      <div className='relative z-10 mx-auto -mt-20 w-full max-w-[1048px] px-4 md:-mt-24 lg:px-8'>
        <div className='relative z-20 -mb-11 flex justify-center md:-mb-12'>
          <div className='relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-4 border-white bg-slate-950 shadow-2xl dark:border-slate-800 md:h-24 md:w-24'>
            <Image
              src='/singhbuildstech-logo-256.png'
              alt='SinghBuildsTech emblem'
              width={96}
              height={96}
              className='h-full w-full object-cover'
              priority
            />
          </div>
        </div>

        <article className='overflow-hidden rounded-2xl border border-slate-200 bg-white pt-14 shadow-xl dark:border-slate-800 dark:bg-slate-900 md:pt-16'>
          <div className='px-5 md:px-8'>
            <header className='mx-auto flex max-w-3xl flex-col items-center text-center'>
              <p className='mb-1.5 font-Monda text-xs font-bold uppercase tracking-[0.16em] text-green-700 dark:text-green-400 sm:text-sm'>
                {t('aboutSection.role', 'Technical Architect')}
              </p>
              <h1
                id='profile-hero-title'
                className='mb-2 font-Neuton text-4xl font-semibold leading-tight text-slate-900 dark:text-white md:text-5xl lg:text-6xl'
              >
                Sukhdeep Singh
              </h1>
              <p className='m-0 font-Monda text-sm font-semibold text-slate-600 dark:text-slate-300'>
                {t('aboutSection.location', 'Germany · Architecture, systems and software engineering')}
              </p>
              <p className='mx-auto mb-0 mt-4 max-w-2xl text-balance font-Neuton text-xl font-medium leading-snug text-slate-800 dark:text-slate-100 md:text-2xl'>
                {t('aboutSection.headline', 'Designing systems that hold up in the real world')}
              </p>
              <p className='mx-auto mb-0 mt-2 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base'>
                {t(
                  'aboutSection.heroSummary',
                  '10+ years of architecture and hands-on engineering across embedded systems, networking, distributed platforms, and product software.'
                )}
              </p>
            </header>
          </div>

          <dl
            aria-label='Professional experience at a glance'
            className='mt-6 grid grid-cols-3 border-y border-slate-200 bg-slate-50 px-2 py-4 text-slate-900 transition-colors duration-200 dark:border-slate-800 dark:bg-slate-950/60 dark:text-white sm:px-8 sm:py-5'
          >
            {professionalFacts.map((fact) => (
              <div
                key={fact.label}
                className='flex min-w-0 flex-col items-center justify-center border-r border-slate-200 px-2 text-center last:border-r-0 dark:border-slate-800 sm:px-6'
              >
                <dt className='order-2 mt-1 w-full text-center font-Monda text-xs font-bold uppercase leading-tight tracking-wider text-slate-600 dark:text-slate-300'>
                  {fact.label}
                </dt>
                <dd className='order-1 m-0 w-full text-center font-Neuton text-3xl font-semibold leading-none text-slate-900 dark:text-white sm:text-4xl'>
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className='flex flex-col items-stretch justify-center gap-3 bg-slate-50/70 px-5 py-5 dark:bg-slate-900/60 sm:flex-row sm:items-center sm:py-6'>
            <ScrollLink
              to='contact'
              href='#contact'
              smooth
              offset={-100}
              duration={800}
              className='flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-green-700 px-6 py-3 font-Monda text-sm font-bold text-white shadow transition hover:bg-green-800 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:bg-green-700 dark:hover:bg-green-800 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-slate-900'
            >
              {t('aboutSection.getInTouch', 'Get in touch')}
            </ScrollLink>
            <ScrollLink
              to='projects'
              href='#projects'
              smooth
              offset={-100}
              duration={500}
              className='flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-green-700 px-6 py-3 font-Monda text-sm font-bold text-green-800 transition hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:border-green-500 dark:text-green-300 dark:hover:bg-green-950/40 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-slate-900'
            >
              {t('aboutSection.exploreProjects', 'Explore projects')}
            </ScrollLink>
          </div>
        </article>
      </div>
    </section>
  );
};

export default AboutSection;
