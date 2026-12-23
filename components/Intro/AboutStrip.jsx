import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { FaArrowRight } from 'react-icons/fa6';
import { useLanguage } from '../../utils/LanguageContext';
import PersonalSideModal from './PersonalSideModal';

// The home page's short "about" section: each profile highlight with its first
// sentence, three photos, and a link to /about-me, which keeps the full text
// (IntroHighlight) and every photo story (PersonalSide).
const firstSentence = (text = '') => (text.match(/^.*?[.!?](?=\s|$)/) || [text])[0];

const AboutStrip = () => {
  const { t } = useLanguage();
  const [isPersonalOpen, setIsPersonalOpen] = useState(false);

  // A plain click opens the dialog; modified clicks (new tab, new window) still follow the link.
  const openPersonal = (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setIsPersonalOpen(true);
  };

  const highlights = [1, 2, 3, 4].map((n) => ({
    title: t(`introHighlight.block${n}Title`),
    line: firstSentence(t(`introHighlight.block${n}Text`))
  }));

  const photos = [
    {
      src: '/personal/book-reader.png',
      alt: t('personalSide.readerAlt', 'Sukhdeep enjoying a book'),
      layout: 'aspect-square md:col-span-2 md:aspect-[2/1]',
      sizes: '(max-width: 767px) 33vw, 440px'
    },
    {
      src: '/personal/travel-mysore-palace.jpeg',
      alt: t('personalSide.stories.mysore.alt', 'A cultural stop from Sukhdeep’s travels'),
      layout: 'aspect-square',
      sizes: '(max-width: 767px) 33vw, 220px'
    },
    {
      src: '/personal/travel-lisbon-arch.jpeg',
      alt: t('personalSide.stories.lisbon.alt', 'An evening discovered while travelling'),
      layout: 'aspect-square',
      sizes: '(max-width: 767px) 33vw, 220px'
    }
  ];

  return (
    <section aria-labelledby='about-strip-title' className='relative py-14 md:py-20'>
      <div className='mx-auto w-full max-w-[1048px] px-4 lg:px-8'>
        <header className='mx-auto mb-8 max-w-3xl text-center md:mb-12'>
          <h2 id='about-strip-title' className='mb-3 font-Neuton text-4xl font-semibold leading-tight md:text-5xl'>
            {t('introHighlight.title', 'Profile Highlights')}
          </h2>
          <p className='mx-auto mb-0 max-w-2xl text-slate-600 dark:text-slate-200'>
            {t(
              'introHighlight.desc',
              'A career shaped by complex systems, hands-on development, and the kind of technical variety that keeps the work interesting.'
            )}
          </p>
        </header>

        <div className='grid items-start gap-8 md:grid-cols-[1.05fr_0.95fr] md:gap-12'>
          <ul className='m-0 grid list-none gap-4 p-0 md:gap-5'>
            {highlights.map((item) => (
              <li key={item.title} className='border-t border-slate-200 pt-4 dark:border-slate-700'>
                <h3 className='mb-1 mt-0 font-Neuton text-xl font-semibold leading-tight text-slate-900 dark:text-white md:text-2xl'>
                  {item.title}
                </h3>
                <p className='mb-0 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300'>{item.line}</p>
              </li>
            ))}
          </ul>

          <div>
            <h3 className='mb-3 mt-0 font-Neuton text-xl font-semibold leading-tight text-slate-900 dark:text-white md:text-2xl'>
              {t('personalSide.title', 'Life Beyond the Screen')}
            </h3>
            <div className='grid grid-cols-3 gap-2 md:grid-cols-2'>
              {photos.map((photo) => (
                <div
                  key={photo.src}
                  className={`relative overflow-hidden rounded-xl bg-slate-900 md:rounded-2xl ${photo.layout}`}
                >
                  <Image src={photo.src} alt={photo.alt} fill sizes={photo.sizes} className='object-cover' />
                </div>
              ))}
            </div>
            <div className='mt-5 flex justify-center md:justify-start'>
              <Link
                href='/about-me'
                onClick={openPersonal}
                aria-haspopup='dialog'
                className='inline-flex min-h-11 items-center justify-center rounded-lg border border-green-700 bg-transparent px-6 py-3 font-Monda text-sm font-bold text-green-800 transition hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:border-green-500 dark:text-green-300 dark:hover:bg-green-950/40 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-slate-950'
              >
                {t('aboutStrip.moreAboutMe', 'More about me')}
                <FaArrowRight aria-hidden='true' className='ml-2 text-xs' />
              </Link>
            </div>
          </div>
        </div>
      </div>

      <PersonalSideModal isOpen={isPersonalOpen} onClose={() => setIsPersonalOpen(false)} />
    </section>
  );
};

export default AboutStrip;
