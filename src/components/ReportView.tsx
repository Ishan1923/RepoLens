import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { MermaidBlock } from './MermaidBlock';

interface Props {
  markdown: string;
  repoName: string;
  problemTitle?: string;
}

export function ReportView({ markdown, repoName, problemTitle }: Props) {
  const [copied, setCopied] = useState(false);

  const copyMd = async () => {
    await navigator.clipboard.writeText(markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const downloadMd = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${repoName.replace(/[^\w-]+/g, '_')}_report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="glass-card" style={{ padding: '20px 24px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
          paddingBottom: 14,
          borderBottom: '1px solid var(--glass-border)',
          marginBottom: 18,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: 'var(--accent)' }}>
            Curated Codebase Report
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#ffffff', marginTop: 2 }}>
            {repoName}
          </div>
          {problemTitle && (
            <div style={{ fontSize: 12.5, fontStyle: 'italic', color: 'var(--text-muted)', marginTop: 2 }}>
              “{problemTitle}”
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={copyMd}>
            {copied ? <Check size={14} color="var(--success)" /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy .md'}
          </button>
          <button className="btn btn-primary" onClick={downloadMd}>
            <Download size={14} /> Export .md
          </button>
        </div>
      </div>

      <div className="report-prose">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            table({ children }) {
              return (
                <div className="table-wrap">
                  <table>{children}</table>
                </div>
              );
            },
            code({ className, children, ...props }) {
              const lang = /language-(\w+)/.exec(className || '')?.[1];
              const text = String(children).replace(/\n$/, '');
              if (lang === 'mermaid') {
                return <MermaidBlock code={text} />;
              }
              return (
                <code className={className} {...props}>
                  {children}
                </code>
              );
            },
          }}
        >
          {markdown}
        </ReactMarkdown>
      </div>
    </div>
  );
}
