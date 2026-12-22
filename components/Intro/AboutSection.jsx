import React from 'react';
import Image from 'next/image';
import { Link as ScrollLink } from 'react-scroll';
import { FaCode, FaCubes, FaLightbulb, FaMicrochip, FaNetworkWired } from 'react-icons/fa';
import { useLanguage } from '../../utils/LanguageContext';

const handleKeyboardActivation = (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    event.currentTarget.click();
  }
};

const AboutSection = ({ classProps = '' }) => {
  const { t } = useLanguage();

  const professionalFacts = [
    { value: '10+', label: t('aboutSection.fact1Label', 'Years building software') },
    { value: '6', label: t('aboutSection.fact2Label', 'Technical domains') },
    { value: '5', label: t('aboutSection.fact3Label', 'Core languages') }
  ];

  const profileHighlights = [
    {
      icon: FaCubes,
      text: t(
        'aboutSection.highlight1',
        'More than 18 years of architecture and engineering experience across medical devices, high-frequency trading, autonomous driving, microservices, embedded systems, and network protocols.'
      )
    },
    {
      icon: FaCode,
      text: t(
        'aboutSection.highlight2',
        'Hands-on development expertise spanning C, modern C++, MATLAB, Rust, and Python, with particular depth in embedded C++ and performance-sensitive software.'
      )
    },
    {
      icon: FaMicrochip,
      text: t(
        'aboutSection.highlight3',
        'Dependable service and data-platform design using FastAPI, Actix Web, gRPC, PostgreSQL, MongoDB, Redis, SQLAlchemy, and Diesel.'
      )
    },
    {
      icon: FaNetworkWired,
      text: t(
        'aboutSection.highlight4',
        'Systems expertise covering Docker, Kubernetes, Ansible, Argo CD, TCP/IP, SOME/IP, DHCP, SNMP, IPv4/6, CAN, and proprietary protocols.'
      )
    },
    {
      icon: FaLightbulb,
      text: t(
        'aboutSection.highlight5',
        'A solution-focused approach to turning complex requirements into robust software that teams can confidently operate, maintain, and evolve.'
      )
    }
  ];

  return (
    <section aria-labelledby='profile-hero-title' className={`${classProps} relative isolate pb-12 md:pb-16`}>
      <div className='relative h-72 overflow-hidden md:h-96'>
        <div
          aria-hidden='true'
          className='absolute inset-0 bg-cover bg-center'
          style={{ backgroundImage: "url('/top-back-4.png')" }}
        >
          <div className='absolute inset-0 bg-gradient-to-b from-slate-950/45 to-slate-950/70' />
        </div>
        <div className='pointer-events-none absolute inset-x-0 bottom-0 h-16 overflow-hidden md:h-24'>
          <svg
            aria-hidden='true'
            className='absolute bottom-0 h-full w-full'
            xmlns='http://www.w3.org/2000/svg'
            preserveAspectRatio='none'
            viewBox='0 0 2560 100'
          >
            <polygon className='fill-current text-white dark:text-gray-600' points='2560 0 2560 100 0 100' />
          </svg>
        </div>
      </div>

      <div className='relative z-10 mx-auto -mt-28 w-full max-w-[1048px] px-4 md:-mt-36 lg:px-8'>
        <div className='relative z-20 flex justify-center -mb-12 md:-mb-14'>
          <div className='relative h-24 w-24 md:h-28 md:w-28 rounded-full border-4 border-white shadow-2xl overflow-hidden bg-slate-950 dark:border-slate-800 shrink-0'>
            <Image
              src='/singhbuildstech-logo-256.png'
              alt='SinghBuildsTech emblem'
              width={112}
              height={112}
              className='h-full w-full object-cover'
              priority
            />
          </div>
        </div>

        <article className='overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-500 dark:bg-gray-600 pt-14 md:pt-16'>
          <div className='px-5 md:px-8'>
            <header className='mx-auto mt-2 flex flex-col items-center max-w-3xl text-center md:mt-3'>
              <p className='mb-2 font-Monda text-sm font-bold uppercase tracking-[0.16em] text-orange-700 dark:text-orange-200'>
                {t('aboutSection.role', 'Technical Architect')}
              </p>
              <h1 id='profile-hero-title' className='mb-2 font-Neuton text-4xl font-semibold leading-tight md:text-5xl'>
                Sukhdeep Singh
              </h1>
              <p className='m-0 font-Monda text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-200'>
                {t('aboutSection.location', 'Germany · Architecture, systems and software engineering')}
              </p>
            </header>
          </div>

          <dl
            aria-label='Professional experience at a glance'
            className='mt-7 grid grid-cols-3 border-y border-slate-200 bg-slate-100 px-2 py-5 text-slate-900 transition-colors duration-200 dark:border-slate-800 dark:bg-slate-950 dark:text-white sm:px-8'
          >
            {professionalFacts.map((fact) => (
              <div
                key={fact.label}
                className='flex min-w-0 flex-col items-center justify-center border-r border-slate-300 px-2 text-center last:border-r-0 dark:border-slate-700/60 sm:px-6'
              >
                <dt className='order-2 mt-1 w-full text-center font-Monda text-[0.62rem] font-bold uppercase leading-tight tracking-wider text-slate-600 dark:text-slate-300 sm:text-xs'>
                  {fact.label}
                </dt>
                <dd className='order-1 m-0 w-full text-center font-Rajdhani text-3xl font-extrabold leading-none text-orange-600 dark:text-orange-400 sm:text-4xl'>
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className='mx-auto max-w-4xl px-5 py-8 md:px-10 md:py-10'>
            <div className='mb-7 text-center'>
              <p className='mb-2 font-Neuton text-xl font-semibold md:text-2xl'>
                {t('aboutSection.headline', 'Designing systems that hold up in the real world')}
              </p>
            </div>

            <ul className='m-0 grid list-none gap-4 p-0 md:gap-5'>
              {profileHighlights.map((highlight, idx) => (
                <li
                  key={idx}
                  className='grid grid-cols-[1.75rem_1fr] items-start gap-3 border-b border-slate-200 pb-4 text-left last:border-b-0 last:pb-0 dark:border-slate-500 sm:grid-cols-[2rem_1fr] sm:gap-4'
                >
                  <span className='flex justify-center pt-1.5 text-lg text-slate-700 dark:text-slate-100'>
                    <highlight.icon aria-hidden='true' />
                  </span>
                  <span className='leading-relaxed text-slate-700 dark:text-slate-100'>{highlight.text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className='flex flex-col items-stretch justify-center gap-3 border-t border-slate-200 bg-slate-50 px-5 py-6 dark:border-slate-500 dark:bg-slate-700/35 sm:flex-row sm:items-center'>
            <ScrollLink
              to='contact'
              spy
              smooth
              offset={-100}
              duration={800}
              role='button'
              tabIndex={0}
              onKeyDown={handleKeyboardActivation}
              className='flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-green-700 px-6 py-3 font-Monda font-bold text-white shadow transition hover:bg-green-800 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:bg-green-700 dark:hover:bg-green-800 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-gray-600'
            >
              {t('aboutSection.getInTouch', 'Get in touch')}
            </ScrollLink>
            <ScrollLink
              to='about-me'
              spy
              smooth
              offset={-100}
              duration={500}
              role='button'
              tabIndex={0}
              onKeyDown={handleKeyboardActivation}
              className='flex min-h-11 cursor-pointer items-center justify-center rounded-lg border-2 border-orange-500 px-6 py-3 font-Monda font-bold text-slate-800 transition hover:border-orange-700 hover:bg-orange-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:text-slate-100 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-gray-600'
            >
              {t('aboutSection.viewProfile', 'View full profile')}
            </ScrollLink>
          </div>
        </article>
      </div>
    </section>
  );
};

export default AboutSection;
