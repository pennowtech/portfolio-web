import React from 'react';
import Link from 'next/link';

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#d38b30] focus-visible:outline-offset-2';

const CHART_CARD = 'rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3.5 dark:border-[#463f37] dark:bg-[#191a18]';

const StatusDonutChart = ({ statusBreakdown = [], totalCount = 0 }) => {
  if (totalCount === 0 || statusBreakdown.length === 0) {
    return (
      <div className={CHART_CARD}>
        <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
          Reading Status
        </h3>
        <p className='mt-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>No books recorded yet.</p>
      </div>
    );
  }

  const stops = statusBreakdown.reduce(
    (acc, item) => {
      const start = acc.cursor;
      const end = start + (item.count / totalCount) * 100;
      acc.stops.push(`${item.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`);
      acc.cursor = end;
      return acc;
    },
    { cursor: 0, stops: [] }
  ).stops;

  return (
    <div className={CHART_CARD}>
      <div className='mb-3 flex items-center justify-between gap-2'>
        <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
          Reading Status
        </h3>
        <span className='font-mono text-[11px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
          {totalCount} total
        </span>
      </div>
      <div className='grid grid-cols-1 items-center gap-4 sm:grid-cols-[7.5rem_1fr]'>
        <div
          className='relative mx-auto size-[7.5rem] shrink-0 rounded-full'
          style={{ background: `conic-gradient(${stops.join(', ')})` }}
          role='img'
          aria-label={`Reading status breakdown: ${statusBreakdown
            .map((entry) => `${entry.label} ${entry.count}`)
            .join(', ')}`}
        >
          <div className='absolute inset-[18px] grid place-items-center rounded-full bg-[#fcf8ef] text-center dark:bg-[#191a18]'>
            <span className='leading-none'>
              <strong className='block text-lg font-semibold tabular-nums text-[#302821] dark:text-[#faf3e6]'>
                {totalCount}
              </strong>
              <small className='mt-0.5 block text-[10px] text-[#635648] dark:text-[#c9bbaa]'>books</small>
            </span>
          </div>
        </div>
        <ul className='m-0 list-none space-y-1.5 p-0 text-xs'>
          {statusBreakdown.map((item) => (
            <li key={item.key} className='grid grid-cols-[auto_1fr_auto] items-center gap-2'>
              <span
                className='size-2.5 shrink-0 rounded-full'
                style={{ backgroundColor: item.color }}
                aria-hidden='true'
              />
              <span className='truncate text-[#302821] dark:text-[#faf3e6]'>{item.label}</span>
              <span className='font-mono text-[11px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
                {item.count} <span className='opacity-75'>({item.pct}%)</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

const ShelfBarChart = ({ shelfBreakdown = [] }) => {
  if (shelfBreakdown.length === 0) {
    return null;
  }
  const maxCount = Math.max(1, ...shelfBreakdown.map((s) => s.count));

  return (
    <div className={CHART_CARD}>
      <div className='mb-3 flex items-center justify-between gap-2'>
        <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
          Books by Shelf
        </h3>
        <span className='font-mono text-[11px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
          {shelfBreakdown.length} shelves
        </span>
      </div>
      <ul className='m-0 list-none space-y-2.5 p-0' aria-label='Books grouped by shelf'>
        {shelfBreakdown.map((shelf, index) => {
          const widthPct = Math.max(6, Math.round((shelf.count / maxCount) * 100));
          const barClass =
            index === 0
              ? 'bg-[#145b43] dark:bg-[#88dbb6]'
              : index === 1
                ? 'bg-[#d38b30] dark:bg-[#f2b799]'
                : index === 2
                  ? 'bg-[#8d422b] dark:bg-[#d98a6c]'
                  : 'bg-[#8c7d6b] dark:bg-[#c9bbaa]';
          return (
            <li key={shelf.key}>
              <Link
                href={`/admin/books?shelf=${encodeURIComponent(shelf.key)}`}
                className={`group block rounded-lg px-1 py-0.5 transition hover:bg-[#f7f1e3] dark:hover:bg-[#21221f] ${FOCUS_RING}`}
              >
                <div className='mb-1 flex items-center justify-between gap-2 text-xs'>
                  <span className='truncate font-medium text-[#302821] group-hover:text-[#145b43] dark:text-[#faf3e6] dark:group-hover:text-[#88dbb6]'>
                    {shelf.label}
                  </span>
                  <span className='shrink-0 font-mono text-[11px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
                    {shelf.count} ({shelf.pct}%)
                  </span>
                </div>
                <div className='h-2 w-full overflow-hidden rounded-full bg-[#e6decb] dark:bg-[#2f302b]'>
                  <div className={`h-full rounded-full transition-all ${barClass}`} style={{ width: `${widthPct}%` }} />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const LibraryActivityChart = ({
  activitySeries = [],
  cloudCount = 0,
  totalCount = 0,
  pagesRead = 0,
  totalPages = 0
}) => {
  const width = 320;
  const height = 104;
  const padX = 16;
  const padTop = 14;
  const padBottom = 22;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const series =
    activitySeries.length > 0 ? activitySeries : [{ month: '', label: 'Now', added: 0, cumulative: totalCount }];
  const maxVal = Math.max(1, ...series.map((p) => p.cumulative));
  const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;

  const points = series.map((item, i) => {
    const x = padX + i * stepX;
    const y = padTop + innerH - (item.cumulative / maxVal) * innerH;
    return { ...item, x, y };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const baselineY = padTop + innerH;
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`;

  const cloudPct = totalCount > 0 ? Math.round((cloudCount / totalCount) * 100) : 0;
  const pagesPct = totalPages > 0 ? Math.round((pagesRead / totalPages) * 100) : 0;

  return (
    <div className={CHART_CARD}>
      <div className='mb-2 flex items-center justify-between gap-2'>
        <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
          Library Growth (6 mo)
        </h3>
        <span className='font-mono text-[11px] tabular-nums text-[#145b43] dark:text-[#88dbb6]'>
          {totalCount} books
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className='h-auto w-full overflow-visible'
        role='img'
        aria-label={`Library growth over the last 6 months: ${series
          .map((p) => `${p.label} ${p.cumulative}`)
          .join(', ')}`}
      >
        <defs>
          <linearGradient id='libraryGrowthFill' x1='0' y1='0' x2='0' y2='1'>
            <stop offset='0%' stopColor='#145b43' stopOpacity='0.28' />
            <stop offset='100%' stopColor='#145b43' stopOpacity='0.02' />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          y1={baselineY}
          x2={width - padX}
          y2={baselineY}
          className='stroke-[#dfd7c8] dark:stroke-[#463f37]'
          strokeWidth='1'
        />
        <line
          x1={padX}
          y1={padTop}
          x2={width - padX}
          y2={padTop}
          className='stroke-[#e6decb] dark:stroke-[#2f302b]'
          strokeDasharray='3 3'
          strokeWidth='1'
        />
        <path d={areaPath} fill='url(#libraryGrowthFill)' />
        <path
          d={linePath}
          fill='none'
          className='stroke-[#145b43] dark:stroke-[#88dbb6]'
          strokeWidth='2.25'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
        {points.map((p) => (
          <g key={p.month || p.label}>
            <circle
              cx={p.x}
              cy={p.y}
              r='3.5'
              className='fill-[#fcf8ef] stroke-[#145b43] dark:fill-[#191a18] dark:stroke-[#88dbb6]'
              strokeWidth='2'
            >
              <title>{`${p.label}: ${p.cumulative} total (+${p.added} updated/added)`}</title>
            </circle>
            <text
              x={p.x}
              y={height - 5}
              textAnchor='middle'
              className='fill-[#635648] font-mono text-[10px] dark:fill-[#c9bbaa]'
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>

      <div className='mt-2.5 grid grid-cols-2 gap-2 border-t border-[#e6decb] pt-2.5 text-[11px] dark:border-[#2f302b]'>
        <div>
          <span className='block text-[#635648] dark:text-[#c9bbaa]'>Cloud ready</span>
          <strong className='font-mono tabular-nums text-[#302821] dark:text-[#faf3e6]'>
            {cloudCount}/{totalCount}{' '}
            <span className='font-normal text-[#635648] dark:text-[#c9bbaa]'>({cloudPct}%)</span>
          </strong>
        </div>
        <div className='text-right'>
          <span className='block text-[#635648] dark:text-[#c9bbaa]'>Pages read</span>
          <strong className='font-mono tabular-nums text-[#302821] dark:text-[#faf3e6]'>
            {pagesRead.toLocaleString()}
            {totalPages > 0 && <span className='font-normal text-[#635648] dark:text-[#c9bbaa]'> ({pagesPct}%)</span>}
          </strong>
        </div>
      </div>
    </div>
  );
};

const LibraryInsightsPanel = ({ metrics, totalCount = 0 }) => {
  const safeMetrics = metrics || {
    statusBreakdown: [],
    shelfBreakdown: [],
    activitySeries: [],
    cloudCount: 0,
    totalPages: 0,
    pagesRead: 0
  };

  return (
    <div className='flex flex-col gap-3' data-testid='library-insights-panel'>
      <StatusDonutChart statusBreakdown={safeMetrics.statusBreakdown} totalCount={totalCount} />
      <ShelfBarChart shelfBreakdown={safeMetrics.shelfBreakdown} />
      <LibraryActivityChart
        activitySeries={safeMetrics.activitySeries}
        cloudCount={safeMetrics.cloudCount}
        totalCount={totalCount}
        pagesRead={safeMetrics.pagesRead}
        totalPages={safeMetrics.totalPages}
      />
    </div>
  );
};

export default LibraryInsightsPanel;
