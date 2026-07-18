import React, { useEffect, useState } from 'react';
import SchoolLogo from './components/SchoolLogo';
import SubstitutionTable from './components/SubstitutionTable';
import ScanToDocument from './components/ScanToDocument';
import './theme/tokens.css';

const SAMPLE_SUBSTITUTIONS = [
  { period: 1, className: '10', section: 'B', medium: 'ENGLISH', subject: 'Mathematics', regularTeacher: 'Mr. R. Sharma', substituteTeacher: 'Mrs. K. Verma', status: 'COVERED' },
  { period: 2, className: '9', section: 'A', medium: 'HINDI', subject: 'Science', regularTeacher: 'Mrs. P. Gupta', substituteTeacher: null, status: 'FREE_PERIOD' },
  { period: 3, className: '11', section: 'C', medium: 'ENGLISH', subject: 'English', regularTeacher: 'Ms. A. Kapoor', substituteTeacher: 'Mr. D. Singh', status: 'MERGED' },
];

export default function App() {
  const [theme, setTheme] = useState('light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <div style={{ minHeight: '100vh', position: 'relative' }}>
      {/* Full-page subtle school watermark */}
      <div className="school-watermark" aria-hidden="true" />
      <div style={{
        position: 'fixed', inset: 0, zIndex: -1, display: 'flex',
        alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
      }}>
        <SchoolLogo size={560} glow={false} variant="watermark" />
      </div>

      {/* Header */}
      <header style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '18px 28px', position: 'sticky', top: 0, zIndex: 10,
      }} className="glass-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <SchoolLogo size={56} glow />
          <div>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 20, margin: 0 }}>
              Go School Homework
            </h1>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              GBSSS No. 2 Uttam Nagar
            </p>
          </div>
        </div>

        <button
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          aria-label="Toggle dark mode"
          style={{
            border: '1px solid var(--glass-border)', background: 'transparent',
            color: 'var(--text-primary)', borderRadius: 'var(--radius-sm)',
            padding: '8px 14px', cursor: 'pointer',
          }}
        >
          {theme === 'light' ? '🌙 Dark' : '☀️ Light'}
        </button>
      </header>

      {/* Dashboard grid */}
      <main style={{ padding: 28, display: 'grid', gap: 24, maxWidth: 1200, margin: '0 auto' }}>
        <SubstitutionTable rows={SAMPLE_SUBSTITUTIONS} date="Wednesday, 15 July 2026" />
        <ScanToDocument onSave={(md) => console.log('Saved document markdown:', md)} />
      </main>
    </div>
  );
}
