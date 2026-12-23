import React from 'react';
import Link from 'next/link';

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#d38b30] focus-visible:outline-offset-2';

const CHART_CARD = 'rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3.5 dark:border-[#463f37] dark:bg-[#191a18]';

const IssueStatusDonutChart = ({ statusBreakdown = [], totalCount = 0 }) => {
  if (totalCount === 0 || statusBreakdown.length === 0) {
    return (
      <div className={CHART_CARD}>
        <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
          Issue Status
        </h3>
        <p className='mt-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>No issues recorded yet.</p>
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
          Issue Status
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
          aria-label={`Issue status breakdown: ${statusBreakdown
            .map((entry) => `${entry.label} ${entry.count}`)
            .join(', ')}`}
        >
          <div className='absolute inset-[18px] grid place-items-center rounded-full bg-[#fcf8ef] text-center dark:bg-[#191a18]'>
            <span className='leading-none'>
              <strong className='block text-lg font-semibold tabular-nums text-[#302821] dark:text-[#faf3e6]'>
                {totalCount}
              </strong>
              <small className='mt-0.5 block text-[10px] text-[#635648] dark:text-[#c9bbaa]'>issues</small>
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

const PriorityBarChart = ({ priorityBreakdown = [], projectKey = '' }) => {
  if (priorityBreakdown.length === 0) return null;
  const maxCount = Math.max(1, ...priorityBreakdown.map((p) => p.count));
  const targetHref = projectKey
    ? `/admin/issues?view=backlog&project=${encodeURIComponent(projectKey)}`
    : '/admin/issues?view=backlog';

  return (
    <div className={CHART_CARD}>
      <div className='mb-3 flex items-center justify-between gap-2'>
        <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
          Priority Mix
        </h3>
        <span className='font-mono text-[11px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
          {priorityBreakdown.length} levels
        </span>
      </div>
      <ul className='m-0 list-none space-y-2.5 p-0' aria-label='Issues grouped by priority'>
        {priorityBreakdown.map((item) => {
          const widthPct = Math.max(6, Math.round((item.count / maxCount) * 100));
          return (
            <li key={item.key}>
              <Link
                href={targetHref}
                className={`group block rounded-lg px-1 py-0.5 transition hover:bg-[#f7f1e3] dark:hover:bg-[#21221f] ${FOCUS_RING}`}
              >
                <div className='mb-1 flex items-center justify-between gap-2 text-xs'>
                  <span className='truncate font-medium text-[#302821] group-hover:text-[#145b43] dark:text-[#faf3e6] dark:group-hover:text-[#88dbb6]'>
                    {item.label}
                  </span>
                  <span className='shrink-0 font-mono text-[11px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
                    {item.count} ({item.pct}%)
                  </span>
                </div>
                <div className='h-2 w-full overflow-hidden rounded-full bg-[#e6decb] dark:bg-[#2f302b]'>
                  <div
                    className={`h-full rounded-full transition-all ${item.barClass}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const IssueActivityChart = ({
  activitySeries = [],
  totalCount = 0,
  issueStats = { closed: 0, total: 0 },
  featureStats = { implemented: 0, total: 0 }
}) => {
  const width = 320;
  const height = 104;
  const padX = 16;
  const padTop = 14;
  const padBottom = 22;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const series =
    activitySeries.length > 0
      ? activitySeries
      : [{ month: '', label: 'Now', added: 0, completed: 0, cumulativeTotal: totalCount, cumulativeDone: 0 }];
  const maxVal = Math.max(1, ...series.map((p) => p.cumulativeTotal));
  const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;

  const totalPoints = series.map((item, i) => ({
    ...item,
    x: padX + i * stepX,
    y: padTop + innerH - (item.cumulativeTotal / maxVal) * innerH
  }));

  const donePoints = series.map((item, i) => ({
    ...item,
    x: padX + i * stepX,
    y: padTop + innerH - (item.cumulativeDone / maxVal) * innerH
  }));

  const baselineY = padTop + innerH;
  const totalLine = totalPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const totalArea = `${totalLine} L ${totalPoints[totalPoints.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${totalPoints[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
  const doneLine = donePoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const issuePct = issueStats.total > 0 ? Math.round((issueStats.closed / issueStats.total) * 100) : 0;
  const featurePct = featureStats.total > 0 ? Math.round((featureStats.implemented / featureStats.total) * 100) : 0;

  return (
    <div className={CHART_CARD}>
      <div className='mb-2 flex items-center justify-between gap-2'>
        <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
          Issue Activity (6 mo)
        </h3>
        <div className='flex items-center gap-2.5 text-[10px] text-[#635648] dark:text-[#c9bbaa]'>
          <span className='inline-flex items-center gap-1'>
            <span className='size-1.5 rounded-full bg-[#d38b30] dark:bg-[#f2b799]' aria-hidden='true' />
            Total
          </span>
          <span className='inline-flex items-center gap-1'>
            <span className='size-1.5 rounded-full bg-[#145b43] dark:bg-[#88dbb6]' aria-hidden='true' />
            Done
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className='h-auto w-full overflow-visible'
        role='img'
        aria-label={`Issue activity over the last 6 months: ${series
          .map((p) => `${p.label} ${p.cumulativeTotal} total and ${p.cumulativeDone} done`)
          .join(', ')}`}
      >
        <defs>
          <linearGradient id='issueActivityFill' x1='0' y1='0' x2='0' y2='1'>
            <stop offset='0%' stopColor='#d38b30' stopOpacity='0.24' />
            <stop offset='100%' stopColor='#d38b30' stopOpacity='0.02' />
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
        <path d={totalArea} fill='url(#issueActivityFill)' />
        <path
          d={totalLine}
          fill='none'
          className='stroke-[#d38b30] dark:stroke-[#f2b799]'
          strokeWidth='2'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
        <path
          d={doneLine}
          fill='none'
          className='stroke-[#145b43] dark:stroke-[#88dbb6]'
          strokeWidth='2.25'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
        {totalPoints.map((p, idx) => (
          <g key={p.month || p.label}>
            <circle
              cx={p.x}
              cy={p.y}
              r='3'
              className='fill-[#fcf8ef] stroke-[#d38b30] dark:fill-[#191a18] dark:stroke-[#f2b799]'
              strokeWidth='1.75'
            >
              <title>{`${p.label}: ${p.cumulativeTotal} total (+${p.added})`}</title>
            </circle>
            <circle
              cx={donePoints[idx].x}
              cy={donePoints[idx].y}
              r='3'
              className='fill-[#fcf8ef] stroke-[#145b43] dark:fill-[#191a18] dark:stroke-[#88dbb6]'
              strokeWidth='1.75'
            >
              <title>{`${p.label}: ${donePoints[idx].cumulativeDone} done (+${donePoints[idx].completed})`}</title>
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
          <span className='block text-[#635648] dark:text-[#c9bbaa]'>Bugs &amp; tasks</span>
          <strong className='font-mono tabular-nums text-[#302821] dark:text-[#faf3e6]'>
            {issueStats.closed}/{issueStats.total}{' '}
            <span className='font-normal text-[#635648] dark:text-[#c9bbaa]'>({issuePct}%)</span>
          </strong>
        </div>
        <div className='text-right'>
          <span className='block text-[#635648] dark:text-[#c9bbaa]'>Stories &amp; epics</span>
          <strong className='font-mono tabular-nums text-[#302821] dark:text-[#faf3e6]'>
            {featureStats.implemented}/{featureStats.total}{' '}
            <span className='font-normal text-[#635648] dark:text-[#c9bbaa]'>({featurePct}%)</span>
          </strong>
        </div>
      </div>
    </div>
  );
};

const IssueboardInsightsPanel = ({ metrics, issueStats, featureStats, projectKey = '', totalCount = 0 }) => {
  const safeMetrics = metrics || {
    statusBreakdown: [],
    priorityBreakdown: [],
    activitySeries: []
  };

  return (
    <div className='flex flex-col gap-3' data-testid='issueboard-insights-panel'>
      <IssueStatusDonutChart statusBreakdown={safeMetrics.statusBreakdown} totalCount={totalCount} />
      <PriorityBarChart priorityBreakdown={safeMetrics.priorityBreakdown} projectKey={projectKey} />
      <IssueActivityChart
        activitySeries={safeMetrics.activitySeries}
        totalCount={totalCount}
        issueStats={issueStats}
        featureStats={featureStats}
      />
    </div>
  );
};

export default IssueboardInsightsPanel;
