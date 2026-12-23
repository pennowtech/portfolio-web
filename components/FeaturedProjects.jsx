import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Link as ScrollLink } from 'react-scroll';
import { FaArrowUpRightFromSquare, FaCheck, FaChevronDown, FaCubes, FaLock } from 'react-icons/fa6';
import { useLanguage } from '../utils/LanguageContext';
import TechnicalToolkitModal from './TechnicalToolkitModal';
import { architectureBlueprints } from './BlueprintViewer';

const chipClass =
  'rounded-full border border-slate-300 bg-slate-100/80 px-3 py-1 font-Monda text-xs font-bold text-slate-700 shadow-xs dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200';

// Phones show the first few technologies plus a count, so cards stay short.
const MOBILE_TECH_LIMIT = 3;

const TechnologyList = ({ project, t }) => {
  const extra = project.technologies.length - MOBILE_TECH_LIMIT;
  return (
    <ul aria-label={`${project.title} technologies`} className='m-0 flex list-none flex-wrap gap-2 p-0'>
      {project.technologies.map((technology, index) => (
        <li key={technology} className={`${chipClass} ${index >= MOBILE_TECH_LIMIT ? 'max-sm:hidden' : ''}`}>
          {technology}
        </li>
      ))}
      {extra > 0 && (
        <li className={`${chipClass} sm:hidden`}>
          <span aria-hidden='true'>+{extra}</span>
          <span className='sr-only'>
            {extra} {t('projects.moreTechnologies', 'more technologies')}
          </span>
        </li>
      )}
    </ul>
  );
};

// Lingora's architecture, folded into its card: closed by default, four stages when open.
const BlueprintDisclosure = ({ blueprint, t }) => (
  <details className='group/bp mt-5 rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950/60'>
    <summary className='flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 font-Monda text-sm font-bold text-green-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 dark:text-green-300 dark:focus-visible:ring-green-400 [&::-webkit-details-marker]:hidden'>
      {t('projects.howItsBuilt', 'How it’s built — 4-stage architecture')}
      <FaChevronDown
        aria-hidden='true'
        className='shrink-0 text-xs transition-transform group-open/bp:rotate-180 motion-reduce:transition-none'
      />
    </summary>
    <ol className='m-0 grid list-none gap-3 px-4 pb-4 pt-1'>
      {blueprint.nodes.map((node, index) => (
        <li key={node.id} className='grid grid-cols-[1.75rem_1fr] items-start gap-3'>
          <span
            aria-hidden='true'
            className='grid size-7 place-items-center rounded-full bg-green-100 font-Monda text-xs font-bold text-green-800 dark:bg-green-950 dark:text-green-300'
          >
            {index + 1}
          </span>
          <span>
            <strong className='block font-Monda text-sm text-slate-900 dark:text-white'>
              {t(`architectureSpotlight.${blueprint.id}.nodes.${index}.label`, node.label)}
            </strong>
            <span className='text-sm text-slate-600 dark:text-slate-300'>
              {t(`architectureSpotlight.${blueprint.id}.nodes.${index}.detail`, node.detail)}
            </span>
          </span>
        </li>
      ))}
    </ol>
  </details>
);

const ProjectAction = ({ project, t, primary = false }) =>
  project.href ? (
    <div className='flex flex-wrap items-center gap-3'>
      <Link
        href={project.href}
        target='_blank'
        rel='noopener noreferrer'
        className={`inline-flex min-h-11 items-center justify-center rounded-lg px-5 font-Monda text-sm font-bold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-slate-900 ${primary ? 'bg-green-700 text-white shadow-md hover:bg-green-800 dark:bg-green-700 dark:hover:bg-green-800' : 'border border-green-700 bg-transparent text-green-800 hover:bg-green-50 dark:border-green-500 dark:text-green-300 dark:hover:bg-green-950/40'}`}
      >
        {t('projects.exploreGithub', 'Explore on GitHub')}
        <FaArrowUpRightFromSquare aria-hidden='true' className='ml-2 text-xs' />
      </Link>
    </div>
  ) : (
    <div className='flex flex-wrap items-center justify-between gap-2'>
      <p className='mb-0 flex min-h-11 items-center font-Monda text-sm font-semibold text-slate-600 dark:text-slate-300'>
        <FaLock aria-hidden='true' className='mr-2' />
        {t('projects.privateDevelopment', 'Private product development')}
      </p>
      <ScrollLink
        to='contact'
        smooth
        offset={-100}
        duration={500}
        className='inline-flex min-h-11 cursor-pointer items-center font-Monda text-xs font-bold text-green-700 underline underline-offset-4 hover:text-green-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 dark:text-green-400 dark:focus-visible:ring-green-400'
      >
        {t('projects.askArchitecture', 'Ask about the architecture')}
      </ScrollLink>
    </div>
  );

const ProjectImage = ({ project, featured = false }) => (
  <div
    className={`relative overflow-hidden ${featured ? 'aspect-[2/1] sm:aspect-[16/10] lg:aspect-auto lg:min-h-[30rem]' : 'aspect-[21/9] sm:aspect-[16/10]'}`}
  >
    <Image
      src={project.image}
      alt={project.imageAlt}
      fill
      sizes={featured ? '(max-width: 1023px) 100vw, 55vw' : '(max-width: 767px) 100vw, 50vw'}
      className='m-0 object-cover object-top transition-transform duration-700 ease-out motion-safe:group-hover:scale-105'
    />
    <div className='absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent' />
    <span className='absolute bottom-4 left-4 rounded-full border border-orange-500/40 bg-slate-950/80 px-3.5 py-1 font-Monda text-xs font-bold tracking-wide text-orange-400 backdrop-blur-md shadow-md'>
      {project.label}
    </span>
  </div>
);

const FeaturedProject = ({ project, t }) => (
  <article className='not-prose group relative grid min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl transition-[border-color,box-shadow] duration-300 hover:border-green-700/50 hover:shadow-2xl dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-green-500/40 lg:grid-cols-[1.15fr_0.85fr]'>
    <ProjectImage project={project} featured />
    <div className='flex flex-col justify-center p-5 sm:p-8 lg:p-10'>
      <div className='mb-3 inline-flex items-center gap-2'>
        <span aria-hidden='true' className='size-2 rounded-full bg-green-600 dark:bg-green-400' />
        <span className='font-Monda text-xs font-bold uppercase tracking-[0.16em] text-green-700 dark:text-green-400'>
          {t('projects.featuredLabel', 'Featured project')}
        </span>
      </div>
      <h3 className='mb-4 mt-0 font-Neuton text-3xl font-semibold leading-tight text-slate-900 dark:text-white sm:text-4xl'>
        {project.title}
      </h3>
      <p className='mb-4 text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:mb-6'>{project.description}</p>

      <ul className='mb-6 mt-0 hidden list-none gap-2.5 p-0 text-sm text-slate-700 dark:text-slate-200 sm:grid'>
        {project.highlights.map((highlight) => (
          <li key={highlight} className='flex items-start gap-2.5'>
            <FaCheck aria-hidden='true' className='mt-1 shrink-0 text-green-600 dark:text-green-400' />
            <span>{highlight}</span>
          </li>
        ))}
      </ul>

      <TechnologyList project={project} t={t} />
      <div className='mt-6 sm:mt-8'>
        <ProjectAction project={project} t={t} primary />
      </div>
    </div>
  </article>
);

const SupportingProject = ({ project, t }) => (
  <article className='not-prose group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg transition-[transform,border-color,box-shadow] duration-300 motion-safe:hover:-translate-y-1.5 hover:border-green-700/50 hover:shadow-2xl dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-green-500/40'>
    <ProjectImage project={project} />
    <div className='flex flex-1 flex-col p-5 sm:p-7'>
      <h3 className='mb-3 mt-0 font-Neuton text-2xl font-semibold leading-tight text-slate-900 dark:text-white sm:text-3xl'>
        {project.title}
      </h3>
      <p className='mb-4 line-clamp-3 text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:mb-6 sm:line-clamp-none'>
        {project.description}
      </p>
      <div className='mt-auto'>
        <TechnologyList project={project} t={t} />
        {project.blueprint && <BlueprintDisclosure blueprint={project.blueprint} t={t} />}
        <div className='mt-4 sm:mt-6'>
          <ProjectAction project={project} t={t} />
        </div>
      </div>
    </div>
  </article>
);

const FeaturedProjects = () => {
  const { t } = useLanguage();
  const [isToolkitOpen, setIsToolkitOpen] = useState(false);
  const lingoraBlueprint = architectureBlueprints.find((blueprint) => blueprint.id === 'lingora-ai-platform');
  const otherBlueprints = architectureBlueprints.filter((blueprint) => blueprint.id !== lingoraBlueprint.id);

  const projects = [
    {
      title: t('projects.rustyCanStudio.title', 'Rusty CAN Studio'),
      image: '/projects/rusty-can-studio.jpg',
      imageAlt: t(
        'projects.rustyCanStudio.imageAlt',
        'Engineering workstation visualizing CAN bus traffic and embedded network signals'
      ),
      description: t(
        'projects.rustyCanStudio.description',
        'A desktop engineering workbench that turns complex CAN and CAN-FD traffic into inspectable, decodable, and repeatable workflows—without requiring a custom tool for every test scenario.'
      ),
      technologies: ['Rust', 'Tauri', 'React', 'TypeScript', 'CAN-FD'],
      highlights: t('projects.rustyCanStudio.highlights', [
        'Live and offline trace analysis',
        'Profile-driven protocol decoding',
        'Repeatable test simulation'
      ]),
      href: 'https://github.com/pennowtech/rusty-can-studio',
      label: t('projects.rustyCanStudio.label', 'Flagship engineering tool')
    },
    {
      title: t('projects.lingora.title', 'Lingora'),
      image: '/projects/lingora.png',
      imageAlt: t(
        'projects.lingora.imageAlt',
        'Cross-platform language learning system with connected semantic concepts and review cards'
      ),
      description: t(
        'projects.lingora.description',
        'An AI-native, local-first language platform built around German morphology, contextual meaning clusters, validated generation, and FSRS-based review across mobile and desktop.'
      ),
      technologies: ['React Native', 'Tauri', 'SQLite', 'TypeScript', 'AI'],
      href: 'https://github.com/pennowtech/Lingora',
      blueprint: lingoraBlueprint,
      label: t('projects.lingora.label', 'AI architecture')
    },
    {
      title: t('projects.shelfie.title', 'Shelfie'),
      image: '/projects/shelfie.jpg',
      imageAlt: t(
        'projects.shelfie.imageAlt',
        'Offline-first digital library with reading, annotation, vocabulary, and synchronization tools'
      ),
      description: t(
        'projects.shelfie.description',
        'A mature offline-first Android library and eBook reader with lending, annotations, vocabulary practice, privacy-aware AI assistance, and conflict-safe optional synchronization.'
      ),
      technologies: ['React Native', 'Expo', 'WatermelonDB', 'Firebase'],
      label: t('projects.shelfie.label', 'Product engineering')
    }
  ];

  const [featuredProject, ...supportingProjects] = projects;

  return (
    <section
      aria-labelledby='projects-title'
      className='relative isolate py-14 text-slate-900 dark:text-white md:py-20'
    >
      <div className='mx-auto w-full max-w-[1048px] px-4 lg:px-8'>
        <header className='mx-auto mb-8 max-w-3xl text-center md:mb-14'>
          <h2
            id='projects-title'
            className='mb-4 font-Neuton text-3xl font-semibold leading-tight text-slate-900 dark:text-white md:text-4xl lg:text-5xl'
          >
            {t('projects.title', 'Projects built around real problems')}
          </h2>
          <p className='mx-auto mb-0 max-w-2xl text-base text-slate-600 dark:text-slate-300 md:text-lg'>
            {t(
              'projects.desc',
              'Three products that bring together systems thinking, hands-on engineering, and architecture designed to hold up beyond the first release.'
            )}
          </p>
        </header>

        <FeaturedProject project={featuredProject} t={t} />

        <div className='mt-6 grid grid-cols-1 gap-6 sm:mt-10 sm:gap-8 md:grid-cols-2 md:[&:has(details[open])]:items-start lg:gap-10'>
          {supportingProjects.map((project) => (
            <SupportingProject key={project.title} project={project} t={t} />
          ))}
        </div>

        <div className='mt-10 flex justify-center'>
          <button
            type='button'
            onClick={() => setIsToolkitOpen(true)}
            className='flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-green-700 bg-transparent px-6 py-3 text-center font-Monda text-sm font-bold text-green-800 transition hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:border-green-500 dark:text-green-300 dark:hover:bg-green-950/40 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-slate-900'
          >
            <FaCubes aria-hidden='true' className='mr-2 shrink-0' />
            {t('projects.viewToolkit', 'View full technical toolkit & 3 more blueprints')}
          </button>
        </div>
      </div>

      <TechnicalToolkitModal isOpen={isToolkitOpen} setIsOpen={setIsToolkitOpen} blueprints={otherBlueprints} />
    </section>
  );
};

export default FeaturedProjects;
