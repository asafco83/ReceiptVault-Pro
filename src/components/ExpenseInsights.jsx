import { useMemo, useState } from 'react';
import { CONFIG } from '../config.js';
import { getGroupColor } from '../lib/preferences.js';
import { useLanguage } from '../contexts/LanguageContext.jsx';

function getCurrencyObj(code) {
  return CONFIG.CURRENCIES.find((c) => c.code === code) || { code, symbol: code, country: '' };
}

function monthKey(dateStr, createdTime) {
  let d = null;
  if (dateStr) {
    const parsed = new Date(dateStr);
    if (!isNaN(parsed)) d = parsed;
  }
  if (!d && createdTime) {
    const parsed = new Date(createdTime);
    if (!isNaN(parsed)) d = parsed;
  }
  if (!d) return null;
  return d.toISOString().slice(0, 7);
}

function monthLabelParts(key, locale) {
  const d = new Date(key + '-01T00:00:00');
  return {
    month: d.toLocaleDateString(locale, { month: 'short' }),
    year: d.toLocaleDateString(locale, { year: '2-digit' }),
  };
}

function formatAmount(n) {
  if (!isFinite(n)) return '0';
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

const RANGE_OPTIONS = [
  { key: '3m', months: 3 },
  { key: '6m', months: 6 },
  { key: '12m', months: 12 },
  { key: 'all', months: null },
];

export default function ExpenseInsights({ receipts }) {
  const { t, lang } = useLanguage();
  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  const [rangeKey, setRangeKey] = useState('6m');
  const [activeMonthIdx, setActiveMonthIdx] = useState(null);
  const stats = useMemo(() => {
    if (!receipts.length) return null;

    let total = 0;
    let count = 0;
    const byGroup = new Map();
    const byMonth = new Map();
    const byCurrency = new Map();

    for (const r of receipts) {
      const p = r.appProperties || {};
      const amt = parseFloat(p.rv_amount);
      if (!isFinite(amt)) continue;
      total += amt;
      count += 1;

      const group = p.rv_group || 'General';
      byGroup.set(group, (byGroup.get(group) || 0) + amt);

      const mk = monthKey(p.rv_date, r.createdTime);
      if (mk) byMonth.set(mk, (byMonth.get(mk) || 0) + amt);

      const cur = p.rv_currency || 'ILS';
      byCurrency.set(cur, (byCurrency.get(cur) || 0) + 1);
    }

    const groupTotals = [...byGroup.entries()]
      .map(([name, value]) => ({ name, value, color: getGroupColor(name) }))
      .sort((a, b) => b.value - a.value);

    const allMonthEntries = [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]));

    const mostCommonCurrency = [...byCurrency.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'ILS';
    const mixedCurrency = byCurrency.size > 1;

    return {
      total,
      count,
      avg: count ? total / count : 0,
      groupTotals,
      allMonthEntries,
      currency: getCurrencyObj(mostCommonCurrency),
      mixedCurrency,
    };
  }, [receipts]);

  const monthEntries = useMemo(() => {
    if (!stats) return [];
    const range = RANGE_OPTIONS.find((r) => r.key === rangeKey);
    const months = range?.months;
    const dataMap = new Map(stats.allMonthEntries);

    let startKey, endKey;
    if (months) {
      const now = new Date();
      const endY = now.getUTCFullYear();
      const endM = now.getUTCMonth() + 1;
      endKey = `${endY}-${String(endM).padStart(2, '0')}`;
      const startDate = new Date(Date.UTC(endY, endM - 1 - (months - 1), 1));
      startKey = `${startDate.getUTCFullYear()}-${String(startDate.getUTCMonth() + 1).padStart(2, '0')}`;
    } else {
      if (stats.allMonthEntries.length === 0) return [];
      startKey = stats.allMonthEntries[0][0];
      endKey = stats.allMonthEntries[stats.allMonthEntries.length - 1][0];
    }

    const result = [];
    let [y, m] = startKey.split('-').map(Number);
    const [ey, em] = endKey.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      result.push([key, dataMap.get(key) || 0]);
      m++;
      if (m > 12) { m = 1; y++; }
    }
    return result;
  }, [stats, rangeKey]);

  if (!stats) {
    return (
      <div className="empty-state">
        <p>{t('insights.empty')}</p>
      </div>
    );
  }

  const { total, count, avg, groupTotals, currency, mixedCurrency } = stats;
  const groupTotalSum = groupTotals.reduce((s, g) => s + g.value, 0) || 1;
  const monthValues = monthEntries.map(([, v]) => v);
  const monthMax = monthValues.length ? Math.max(...monthValues) : 0;
  const nonZeroValues = monthValues.filter((v) => v > 0);
  const nonZeroMin = nonZeroValues.length ? Math.min(...nonZeroValues) : 0;
  const nonZeroRange = monthMax - nonZeroMin;
  const barHeight = (value) => {
    if (value <= 0) return 0;
    if (nonZeroRange <= 0) return monthMax > 0 ? 70 : 0;
    return 18 + ((value - nonZeroMin) / nonZeroRange) * 82;
  };

  return (
    <div className="insights">
      <div className="insights-stats">
        <div className="stat-card">
          <span className="stat-label">{t('insights.total_spent')}</span>
          <span className="stat-value">{currency.symbol}{formatAmount(total)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{t('insights.receipts')}</span>
          <span className="stat-value">{count}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{t('insights.avg')}</span>
          <span className="stat-value">{currency.symbol}{formatAmount(avg)}</span>
        </div>
      </div>

      {mixedCurrency && (
        <p className="insights-note">
          {t('insights.mixed', { code: currency.code })}
        </p>
      )}

      <section className="insights-card">
        <div className="insights-card-header">
          <h3 className="insights-card-title">{t('insights.by_month')}</h3>
          <div className="range-toggle" role="tablist">
            {RANGE_OPTIONS.map((r) => (
              <button
                key={r.key}
                type="button"
                role="tab"
                aria-selected={rangeKey === r.key}
                className={rangeKey === r.key ? 'active' : ''}
                onClick={() => setRangeKey(r.key)}
              >
                {t(`insights.range_${r.key}`)}
              </button>
            ))}
          </div>
        </div>
        {monthEntries.length === 0 ? (
          <div className="empty-state-sm">{t('insights.no_dated')}</div>
        ) : (
          <div className={`bar-chart${monthEntries.length > 6 ? ' bar-chart-compact' : ''}`}>
            {monthEntries.map(([key, value], i) => (
              <div
                className={`bar-col${activeMonthIdx === i ? ' active' : ''}`}
                key={key}
                onMouseEnter={() => setActiveMonthIdx(i)}
                onMouseLeave={() => setActiveMonthIdx((cur) => (cur === i ? null : cur))}
                onClick={() => setActiveMonthIdx((cur) => (cur === i ? null : i))}
              >
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ height: `${barHeight(value)}%`, background: 'var(--primary)' }}
                  >
                    <div className="bar-tooltip" role="tooltip">
                      {currency.symbol}{formatAmount(value)}
                    </div>
                  </div>
                </div>
                <span className="bar-value">{currency.symbol}{formatAmount(value)}</span>
                <span className="bar-label">
                  <span className="bar-label-month">{monthLabelParts(key, locale).month}</span>
                  <span className="bar-label-year">{monthLabelParts(key, locale).year}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="insights-card">
        <h3 className="insights-card-title">{t('insights.by_group')}</h3>
        <div className="donut-row">
          <Donut segments={groupTotals.map((g) => ({ value: g.value, color: g.color }))} total={groupTotalSum} />
          <ul className="donut-legend">
            {groupTotals.map((g) => (
              <li key={g.name}>
                <span className="legend-dot" style={{ background: g.color }} />
                <span className="legend-name" style={{ color: g.color }}>{g.name}</span>
                <span className="legend-value">{currency.symbol}{formatAmount(g.value)}</span>
                <span className="legend-pct">{Math.round((g.value / groupTotalSum) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

function Donut({ segments, total }) {
  const size = 140;
  const stroke = 22;
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;

  let offset = 0;
  const arcs = segments.filter((s) => s.value > 0).map((s, i) => {
    const dash = (s.value / total) * circumference;
    const arc = (
      <circle
        key={i}
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={s.color}
        strokeWidth={stroke}
        strokeDasharray={`${dash} ${circumference - dash}`}
        strokeDashoffset={-offset}
        transform={`rotate(-90 ${cx} ${cy})`}
      />
    );
    offset += dash;
    return arc;
  });

  return (
    <svg className="donut" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--border)" strokeWidth={stroke} />
      {arcs}
    </svg>
  );
}
