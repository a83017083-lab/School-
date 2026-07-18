import React, { useMemo, useState } from 'react';

/**
 * SubstitutionTable — morning arrangement board.
 * Expects `rows` shaped like:
 *  [{ period, className, section, medium, subject, regularTeacher,
 *     substituteTeacher, status: 'COVERED' | 'FREE_PERIOD' | 'MERGED' }]
 */
const STATUS_STYLES = {
  COVERED:     { bg: 'rgba(47,158,104,0.12)',  dot: 'var(--leaf-green)', label: 'Covered' },
  FREE_PERIOD: { bg: 'rgba(192,57,43,0.12)',   dot: 'var(--alert-red)',  label: 'Free Period' },
  MERGED:      { bg: 'rgba(242,169,59,0.14)',  dot: 'var(--marigold)',   label: 'Class Merged' },
};

export default function SubstitutionTable({ rows = [], date }) {
  const [periodFilter, setPeriodFilter] = useState('ALL');

  const periods = useMemo(
    () => ['ALL', ...Array.from(new Set(rows.map((r) => r.period))).sort((a, b) => a - b)],
    [rows]
  );

  const visibleRows = periodFilter === 'ALL' ? rows : rows.filter((r) => r.period === periodFilter);

  return (
    <div className="glass-panel" style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h3 style={{ fontFamily: 'var(--font-display)', margin: 0, fontSize: 20 }}>
            Morning Arrangement
          </h3>
          <p style={{ color: 'var(--text-muted)', margin: '2px 0 0', fontSize: 13, fontFamily: 'var(--font-mono)' }}>
            {date}
          </p>
        </div>
        <select
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
          style={{
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--glass-border)',
            background: 'transparent',
            color: 'var(--text-primary)',
            padding: '6px 10px',
            fontFamily: 'var(--font-body)',
          }}
        >
          {periods.map((p) => (
            <option key={p} value={p}>{p === 'ALL' ? 'All Periods' : `Period ${p}`}</option>
          ))}
        </select>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--text-muted)', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>
              <th style={{ padding: '8px 10px' }}>Period</th>
              <th style={{ padding: '8px 10px' }}>Class</th>
              <th style={{ padding: '8px 10px' }}>Medium</th>
              <th style={{ padding: '8px 10px' }}>Subject</th>
              <th style={{ padding: '8px 10px' }}>Regular Teacher</th>
              <th style={{ padding: '8px 10px' }}>Substitute</th>
              <th style={{ padding: '8px 10px' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, i) => {
              const style = STATUS_STYLES[row.status] || STATUS_STYLES.COVERED;
              return (
                <tr
                  key={i}
                  style={{
                    background: style.bg,
                    borderRadius: 'var(--radius-sm)',
                    transition: 'transform var(--dur-fast) var(--ease-fluid)',
                  }}
                >
                  <td style={{ padding: '10px' }}>{row.period}</td>
                  <td style={{ padding: '10px' }}>{row.className}-{row.section}</td>
                  <td style={{ padding: '10px' }}>{row.medium}</td>
                  <td style={{ padding: '10px' }}>{row.subject}</td>
                  <td style={{ padding: '10px', color: 'var(--text-muted)' }}>{row.regularTeacher}</td>
                  <td style={{ padding: '10px', fontWeight: 600 }}>{row.substituteTeacher || '—'}</td>
                  <td style={{ padding: '10px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: style.dot, display: 'inline-block' }} />
                      {style.label}
                    </span>
                  </td>
                </tr>
              );
            })}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={7} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                  No substitutions recorded for this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
