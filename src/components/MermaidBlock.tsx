import { useEffect, useId, useState } from 'react';
import mermaid from 'mermaid';

mermaid.initialize({
  startOnLoad: false,
  theme: 'dark',
  securityLevel: 'loose',
  themeVariables: {
    darkMode: true,
    background: '#000000',
    primaryColor: '#12141a',
    primaryTextColor: '#f4f6f8',
    primaryBorderColor: '#38bdf8',
    lineColor: '#38bdf8',
    secondaryColor: '#181a22',
    tertiaryColor: '#0f1116',
  },
});

export function MermaidBlock({ code }: { code: string }) {
  const id = useId().replace(/:/g, '_');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    mermaid
      .render(`mmd_${id}`, code.trim())
      .then((res) => {
        if (active) {
          setSvg(res.svg);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Invalid Mermaid syntax');
      });
    return () => {
      active = false;
    };
  }, [code, id]);

  if (error) {
    return (
      <div className="glass-card" style={{ borderColor: 'rgba(251, 191, 36, 0.45)', margin: '12px 0' }}>
        <div style={{ fontSize: 12, color: 'var(--warning)', marginBottom: 6, fontStyle: 'italic' }}>
          Diagram render fallback ({error})
        </div>
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    );
  }

  return (
    <div
      className="glass-card"
      style={{
        overflowX: 'auto',
        margin: '14px 0',
        background: 'rgba(0, 0, 0, 0.72)',
      }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
