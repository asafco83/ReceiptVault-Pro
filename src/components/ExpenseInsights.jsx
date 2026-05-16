import { useMemo } from 'react';
import { CONFIG } from '../config.js';
import { getGroupColor } from '../lib/preferences.js';
import { useLanguage } from '../contexts/LanguageContext.jsx';

function getCurrencyObj(code) {
  return CONFIG.CURRENCIES.find((c) => c.code === code) || { code, symbol: code, country: '' };
}

function monthKey(dateStr, createdTime) {
  const d = createdTime ? new Date(createdTime) : (dateStr ? new Date(dateStr) : null);
  if (!d || isNaN(d)) return null;
  return d.toISOString().slice(0, 7);
}

function monthLabel(key, locale) {
  const d = new Date(key + '-01T00:00:00');
  return d.toLocaleDateString(locale, { month: 'short', year: '2-digit' });
}

function formatAmount(n) {
  if (!isFinite(n)) return '0';
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export default function ExpenseInsights({ receipts }) {
  const { t, lang } = useLanguage();
  const locale = lang === 'he' ? 'he-IL' : 'en-US';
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

    const monthEntries = [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6);

    const mostCommonCurrency = [...byCurrency.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'ILS';
    const mixedCurrency = byCurrency.size > 1;

    return {
      total,
      count,
      avg: count ? total / count : 0,
      groupTotals,
      monthEntries,
      currency: getCurrencyObj(mostCommonCurrency),
      mixedCurrency,
    };
  }, [receipts]);

  if (!stats) {
    return (
      <div className="empty-state">
        <p>{t('insights.empty')}</p>
      </div>
    );
  }

  const { total, count, avg, groupTotals, monthEntries, currency, mixedCurrency } = stats;
  const groupTotalSum = groupTotals.reduce((s, g) => s + g.value, 0) || 1;
  const monthMax = Math.max(0.0001, ...monthEntries.map(([, v]) => v));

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
        <h3 className="insights-card-title">{t('insights.by_month')}</h3>
        {monthEntries.length === 0 ? (
          <div className="empty-state-sm">{t('insights.no_dated')}</div>
        ) : (
          <div className="bar-chart">
            {monthEntries.map(([key, value]) => (
              <div className="bar-col" key={key}>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ height: `${(value / monthMax) * 100}%`, background: 'var(--primary)' }}
                    title={`${currency.symbol}${formatAmount(value)}`}
                  />
                </div>
                <span className="bar-value">{currency.symbol}{formatAmount(value)}</span>
                <span className="bar-label">{monthLabel(key, locale)}</span>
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
