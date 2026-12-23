import React, { Fragment } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import BlueprintViewer from './BlueprintViewer';
import { FaTerminal, FaTimes } from 'react-icons/fa';
import { useLanguage } from '../utils/LanguageContext';
import { skills } from '../utils/consts';

const skillGroups = [
  {
    titleKey: 'Architecture',
    defaultTitle: 'Architecture',
    names: [
      'Microservices Architecture',
      'Domain-Driven Design',
      'Network Architecture',
      'System Design',
      'Distributed Systems',
      'Legacy Modernization'
    ]
  },
  {
    titleKey: 'Architecture Modelling',
    defaultTitle: 'Architecture Modelling',
    names: ['ArchiMate', 'UML', 'C4 Model', 'Architecture Decision Records']
  },
  {
    titleKey: 'Languages',
    defaultTitle: 'Languages',
    names: ['C++ 11/17', 'Rust', 'Python', 'JavaScript', 'Solidity']
  },
  {
    titleKey: 'Frameworks & testing',
    defaultTitle: 'Frameworks & testing',
    names: ['Qt', 'ReactJS', 'Next.JS', 'FastAPI', 'Pytest', 'Jest']
  },
  {
    titleKey: 'Systems & networking',
    defaultTitle: 'Systems & networking',
    names: ['TCP/IP', 'Sockets', 'Wireshark', 'Linux']
  },
  {
    titleKey: 'Data & platforms',
    defaultTitle: 'Data & platforms',
    names: ['PostgreSQL', 'GraphQL', 'Docker', 'Kubernetes', 'PySpark', 'Kafka', 'Git']
  },
  {
    titleKey: 'Middleware',
    defaultTitle: 'Middleware',
    names: ['MQTT', 'gRPC', 'D-Bus', 'ROS']
  }
];

const normalizedName = (name) => {
  if (name === 'JS') return 'JavaScript';
  return name;
};

const groupedSkills = skillGroups.map((group) => ({
  ...group,
  items: group.names.map((name) => skills.find((skill) => normalizedName(skill.name) === name)).filter(Boolean)
}));

export default function TechnicalToolkitModal({ isOpen, setIsOpen, blueprints = [] }) {
  const { t } = useLanguage();

  function closeModal() {
    setIsOpen(false);
  }

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as='div' className='relative z-[110]' onClose={closeModal}>
        <Transition.Child
          as={Fragment}
          enter='ease-out duration-300'
          enterFrom='opacity-0'
          enterTo='opacity-100'
          leave='ease-in duration-200'
          leaveFrom='opacity-100'
          leaveTo='opacity-0'
        >
          <div className='fixed inset-0 bg-slate-950/75 backdrop-blur-md' />
        </Transition.Child>

        <div className='fixed inset-0 overflow-y-auto'>
          <div className='flex min-h-full items-center justify-center p-3 text-center sm:p-6 lg:p-8'>
            <Transition.Child
              as={Fragment}
              enter='ease-out duration-300'
              enterFrom='opacity-0 scale-95'
              enterTo='opacity-100 scale-100'
              leave='ease-in duration-200'
              leaveFrom='opacity-100 scale-100'
              leaveTo='opacity-0 scale-95'
            >
              <Dialog.Panel className='max-h-[85vh] w-full max-w-5xl transform overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-left align-middle shadow-2xl transition-all dark:border-slate-700 dark:bg-slate-900 sm:rounded-3xl sm:p-6 md:p-8'>
                <div className='sticky top-0 z-10 mb-6 flex items-center justify-between border-b border-slate-200 bg-white pb-5 dark:border-slate-800 dark:bg-slate-900 sm:mb-8 sm:pb-6'>
                  <div className='flex items-center gap-3 sm:gap-4'>
                    <div className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-green-700/20 bg-green-50 text-green-700 shadow-inner dark:border-green-500/30 dark:bg-green-950/40 dark:text-green-400 sm:h-12 sm:w-12 sm:rounded-2xl'>
                      <FaTerminal aria-hidden='true' className='text-lg sm:text-xl' />
                    </div>
                    <div>
                      <Dialog.Title
                        as='h2'
                        className='font-Neuton text-2xl font-bold tracking-wide text-slate-900 dark:text-white sm:text-3xl'
                      >
                        {t('introHighlight.toolkitTitle', 'Technical Toolkit')}
                      </Dialog.Title>
                      <p className='mt-0.5 font-Monda text-xs text-slate-600 dark:text-slate-300 sm:mt-1 sm:text-sm'>
                        {t(
                          'introHighlight.toolkitDesc',
                          'Languages, frameworks, and architecture tools I work with daily.'
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type='button'
                    onClick={closeModal}
                    aria-label={t('introHighlight.closeToolkit', 'Close technical toolkit')}
                    className='ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white dark:focus-visible:ring-green-400'
                  >
                    <FaTimes aria-hidden='true' size={20} />
                  </button>
                </div>

                {blueprints.length > 0 && (
                  <section
                    aria-labelledby='toolkit-blueprints-title'
                    className='mb-10 border-b border-slate-200 px-1 pb-10 dark:border-slate-800 sm:px-2'
                  >
                    <h3
                      id='toolkit-blueprints-title'
                      className='mb-2 mt-0 font-Neuton text-2xl font-semibold leading-tight text-slate-900 dark:text-white'
                    >
                      {t('architectureSpotlight.title', 'System Design & Architecture Spotlight')}
                    </h3>
                    <p className='mb-6 max-w-2xl text-sm text-slate-600 dark:text-slate-300'>
                      {t(
                        'architectureSpotlight.desc',
                        'Explore interactive blueprints showing how I structure distributed platforms, embedded systems, and low-latency pipelines.'
                      )}
                    </p>
                    <BlueprintViewer blueprints={blueprints} />
                  </section>
                )}

                <div className='flex flex-col gap-8 px-1 py-2 sm:gap-10 sm:px-2'>
                  {groupedSkills.map((category) => (
                    <div key={category.titleKey} className='flex flex-col'>
                      <h3 className='mb-4 border-b border-slate-200 pb-2 font-Monda text-base font-bold uppercase tracking-widest text-slate-700 dark:border-slate-800 dark:text-slate-200 sm:mb-6 sm:text-lg'>
                        {t(`introHighlight.groups.${category.titleKey}`, category.defaultTitle)}
                      </h3>
                      <div className='flex flex-wrap gap-x-6 gap-y-6 sm:gap-x-10 sm:gap-y-10 md:gap-x-12'>
                        {category.items.map((item) => (
                          <div
                            key={item.name}
                            className='group flex w-20 flex-col items-center justify-start text-center transition-transform hover:-translate-y-1 sm:w-28'
                          >
                            <div className='text-slate-600 drop-shadow-sm transition-colors duration-300 group-hover:text-green-700 dark:text-slate-300 dark:group-hover:text-green-400'>
                              <item.icon aria-hidden='true' className='mb-3 text-4xl sm:mb-4 sm:text-5xl' />
                            </div>
                            <span className='font-Monda text-xs font-semibold leading-tight tracking-wider text-slate-700 group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:text-white sm:text-sm'>
                              {normalizedName(item.name)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className='sticky bottom-0 z-10 mt-8 flex justify-end border-t border-slate-200 bg-white pt-4 dark:border-slate-800 dark:bg-slate-900 sm:mt-12'>
                  <button
                    type='button'
                    className='inline-flex min-h-11 items-center justify-center rounded-lg border border-transparent bg-green-700 px-6 py-2.5 font-Monda text-sm font-bold text-white shadow-lg transition-all hover:bg-green-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:bg-green-600 dark:hover:bg-green-500 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-slate-900 sm:rounded-xl sm:px-8 sm:py-3'
                    onClick={closeModal}
                  >
                    {t('introHighlight.closeToolkit', 'Close Toolkit')}
                  </button>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
