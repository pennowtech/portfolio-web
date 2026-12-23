import React, { useRef, useState } from 'react';
import { useLanguage } from '../utils/LanguageContext';
import { FaArrowDown, FaArrowRight, FaCheck, FaCubes } from 'react-icons/fa6';
import { MdMemory, MdSpeed } from 'react-icons/md';

export const architectureBlueprints = [
  {
    id: 'lingora-ai-platform',
    titleKey: 'blueprint4Title',
    defaultTitle: 'Lingora AI-Native Local-First Architecture',
    categoryKey: 'blueprint4Cat',
    defaultCategory: 'AI & Local-First Platform',
    icon: FaCubes,
    summaryKey: 'blueprint4Summary',
    defaultSummary:
      'Cross-platform AI language learning platform featuring local-first SQLite sync, German morphological parsing, and FSRS spaced repetition.',
    nodes: [
      { id: 'mining', label: 'Context Capture / Mining', detail: 'Clipboard & Web Content Importer' },
      { id: 'parser', label: 'Morphology Engine', detail: 'German Lemmatizer & Semantic Clusters' },
      { id: 'fsrs', label: 'Local SQLite & FSRS Scheduler', detail: 'Offline Spaced-Repetition Cache' },
      { id: 'ai', label: 'LLM Generation & Sync', detail: 'Validated AI Prompts & Conflict-free Sync' }
    ],
    highlightsKey: 'blueprint4Highlights',
    defaultHighlights: [
      'Local-first offline availability with conflict-free background synchronization',
      'Optimized FSRS spaced-repetition memory scheduling engine',
      'German morphology & semantic concept clustering for deep contextual acquisition'
    ]
  },
  {
    id: 'distributed-microservices',
    titleKey: 'blueprint1Title',
    defaultTitle: 'Distributed Service Mesh & Microservices',
    categoryKey: 'blueprint1Cat',
    defaultCategory: 'Distributed Systems',
    icon: FaCubes,
    summaryKey: 'blueprint1Summary',
    defaultSummary:
      'High-throughput, event-driven microservices architecture with gRPC inter-service communication and Redis caching.',
    nodes: [
      { id: 'client', label: 'API Gateway / Edge', detail: 'FastAPI / Envoy Reverse Proxy' },
      { id: 'auth', label: 'Auth & Access Service', detail: 'OAuth2 / JWT Token Validation' },
      { id: 'mesh', label: 'gRPC Service Mesh', detail: 'Actix-Web & Rust Microservices' },
      { id: 'data', label: 'Persistence Layer', detail: 'PostgreSQL + Redis Cache' }
    ],
    highlightsKey: 'blueprint1Highlights',
    defaultHighlights: [
      'Sub-millisecond inter-service latency via gRPC protocol buffers',
      'Fault isolation and automated circuit breaking',
      'Event streaming with Apache Kafka for asynchronous processing'
    ]
  },
  {
    id: 'embedded-can-bus',
    titleKey: 'blueprint2Title',
    defaultTitle: 'Medical Device CAN Bus & Signal Processing',
    categoryKey: 'blueprint2Cat',
    defaultCategory: 'Embedded & Medical Systems',
    icon: MdMemory,
    summaryKey: 'blueprint2Summary',
    defaultSummary:
      'Real-time CAN bus communication & signal decoding architecture for high-reliability medical devices.',
    nodes: [
      { id: 'sensor', label: 'Medical Hardware Sensors', detail: 'CAN Bus Transceiver & Device Nodes' },
      { id: 'decoder', label: 'Rust Native Parser', detail: 'Bit-level DBC Profile Decoder' },
      { id: 'buffer', label: 'Lock-free Ring Buffer', detail: 'Zero-copy Frame Storage' },
      { id: 'ui', label: 'Desktop Diagnostic Workbench', detail: 'Tauri + React High-FPS Render' }
    ],
    highlightsKey: 'blueprint2Highlights',
    defaultHighlights: [
      'Zero-copy memory pipelines for 100% packet retention during diagnostic streaming',
      'Real-time DBC signal decoding and trace recording for medical devices',
      'Cross-platform Rust core with lightweight Tauri GUI frontend'
    ]
  },
  {
    id: 'high-frequency-pipeline',
    titleKey: 'blueprint3Title',
    defaultTitle: 'Low-Latency Trading & Data Pipeline',
    categoryKey: 'blueprint3Cat',
    defaultCategory: 'Performance Engineering',
    icon: MdSpeed,
    summaryKey: 'blueprint3Summary',
    defaultSummary:
      'Performance-critical data pipeline optimized for low-jitter packet processing and instant execution.',
    nodes: [
      { id: 'socket', label: 'Raw TCP / UDP Sockets', detail: 'Kernel Bypass Packet Capture' },
      { id: 'engine', label: 'C++ Order Engine', detail: 'Cache-aligned Data Structures' },
      { id: 'store', label: 'In-Memory Store', detail: 'Ultra-low Latency Key-Value Engine' },
      { id: 'audit', label: 'Audit & Compliance Log', detail: 'Asynchronous Persistent Logger' }
    ],
    highlightsKey: 'blueprint3Highlights',
    defaultHighlights: [
      'Cache-conscious C++ memory alignment avoiding heap allocation spikes',
      'Predictable deterministic execution times for high-frequency workloads',
      'Comprehensive telemetry and Wireshark-compatible packet inspection'
    ]
  }
];

// Tabbed blueprint explorer: one tab per blueprint, a panel with its flow
// nodes and key benefits. Used inside the Technical Toolkit dialog.
const BlueprintViewer = ({ blueprints = architectureBlueprints, label = 'Architecture blueprints' }) => {
  const { t } = useLanguage();
  const [activeBlueprint, setActiveBlueprint] = useState(blueprints[0]);
  const tabRefs = useRef([]);

  const handleTabKeyDown = (event, index) => {
    const count = blueprints.length;
    let nextIndex = -1;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex !== -1) {
      event.preventDefault();
      setActiveBlueprint(blueprints[nextIndex]);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div>
      {/* Blueprint Selector Tabs */}
      <div role='tablist' aria-label={label} className='mb-8 flex flex-wrap items-center justify-center gap-3'>
        {blueprints.map((blueprint, index) => {
          const Icon = blueprint.icon;
          const isActive = activeBlueprint.id === blueprint.id;
          return (
            <button
              type='button'
              role='tab'
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`blueprint-tab-${blueprint.id}`}
              aria-selected={isActive}
              aria-controls={`blueprint-panel-${blueprint.id}`}
              tabIndex={isActive ? 0 : -1}
              key={blueprint.id}
              onClick={() => setActiveBlueprint(blueprint)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`flex min-h-11 items-center gap-2.5 rounded-xl border px-4 py-3 font-Monda text-sm font-bold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:focus-visible:ring-green-400 dark:focus-visible:ring-offset-slate-950 ${
                isActive
                  ? 'border-green-700 bg-green-50 text-green-800 shadow-md ring-1 ring-green-700/20 dark:border-green-500 dark:bg-slate-800 dark:text-green-300'
                  : 'border-slate-300 bg-white/80 text-slate-700 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:border-slate-500 dark:hover:bg-slate-800'
              }`}
            >
              <Icon aria-hidden='true' className='shrink-0 text-lg' />
              <span>{t(`architectureSpotlight.${blueprint.titleKey}`, blueprint.defaultTitle)}</span>
            </button>
          );
        })}
      </div>

      {/* Active Blueprint Visualization Canvas */}
      <div
        role='tabpanel'
        id={`blueprint-panel-${activeBlueprint.id}`}
        aria-labelledby={`blueprint-tab-${activeBlueprint.id}`}
        tabIndex={0}
        className='overflow-hidden rounded-2xl border border-slate-300 bg-white p-6 shadow-xl backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 dark:border-slate-800 dark:bg-slate-900/90 dark:focus-visible:ring-green-400 md:p-8'
      >
        <div className='mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800 md:flex-row md:items-center'>
          <div>
            <span className='inline-flex items-center rounded-full border border-green-700/30 bg-green-50 px-3 py-1 font-Monda text-xs font-bold leading-none text-green-800 dark:border-green-500/40 dark:bg-green-950/40 dark:text-green-300'>
              {t(`architectureSpotlight.${activeBlueprint.categoryKey}`, activeBlueprint.defaultCategory)}
            </span>
            <h3 className='mt-2 font-Neuton text-2xl font-semibold text-slate-900 dark:text-white md:text-3xl'>
              {t(`architectureSpotlight.${activeBlueprint.titleKey}`, activeBlueprint.defaultTitle)}
            </h3>
          </div>
          <p className='max-w-md text-sm text-slate-600 dark:text-slate-300'>
            {t(`architectureSpotlight.${activeBlueprint.summaryKey}`, activeBlueprint.defaultSummary)}
          </p>
        </div>

        {/* Interactive Flow Nodes */}
        <div className='my-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4'>
          {activeBlueprint.nodes.map((node, index) => (
            <div
              key={node.id}
              className='relative flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 transition duration-300 hover:border-green-700/50 hover:shadow-lg dark:border-slate-700 dark:bg-slate-950/70 dark:hover:border-green-500/50'
            >
              <div>
                <div className='mb-2 flex items-center justify-between text-xs font-semibold text-green-700 dark:text-green-400'>
                  <span>Node 0{index + 1}</span>
                  <span aria-hidden='true' className='size-2 rounded-full bg-green-600 dark:bg-green-400' />
                </div>
                <h4 className='font-Monda text-base font-bold text-slate-900 dark:text-white'>
                  {t(`architectureSpotlight.${activeBlueprint.id}.nodes.${index}.label`, node.label)}
                </h4>
                <p className='mt-1 text-xs text-slate-600 dark:text-slate-400'>
                  {t(`architectureSpotlight.${activeBlueprint.id}.nodes.${index}.detail`, node.detail)}
                </p>
              </div>
              {index < activeBlueprint.nodes.length - 1 && (
                <>
                  <div
                    aria-hidden='true'
                    className='pointer-events-none absolute -bottom-5 left-1/2 z-10 -translate-x-1/2 text-green-700 dark:text-green-400 lg:hidden'
                  >
                    <FaArrowDown className='size-3.5' />
                  </div>
                  <div
                    aria-hidden='true'
                    className='pointer-events-none absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 text-green-700 dark:text-green-400 lg:block'
                  >
                    <FaArrowRight className='size-3.5' />
                  </div>
                </>
              )}
            </div>
          ))}
        </div>

        {/* Architectural Key Highlights */}
        <div className='rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40 md:p-5'>
          <h4 className='mb-3 font-Monda text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400'>
            {t('architectureSpotlight.highlightsHeader', 'Key Architectural Benefits')}
          </h4>
          <ul className='m-0 grid list-none gap-2 p-0 text-sm text-slate-700 dark:text-slate-300 md:grid-cols-3'>
            {t(`architectureSpotlight.${activeBlueprint.highlightsKey}`, activeBlueprint.defaultHighlights).map(
              (highlight, i) => (
                <li key={i} className='flex items-start gap-2'>
                  <FaCheck aria-hidden='true' className='mt-1 shrink-0 text-green-600 dark:text-green-400' />
                  <span>{highlight}</span>
                </li>
              )
            )}
          </ul>
        </div>
      </div>
    </div>
  );
};

export default BlueprintViewer;
