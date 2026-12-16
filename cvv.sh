cd /Users/ishanpathak/Desktop/dev/handshake/repo-mindmap

cat << 'EOF' > src/components/MermaidBlock.tsx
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
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let active = true;
    mermaid
      .render(`mmd_${id}`, code.trim())
      .then((res) => {
        if (active) {
          setSvg(res.svg);
          setHasError(false);
        }
      })
      .catch(() => {
        if (active) setHasError(true);
      });
    return () => {
      active = false;
    };
  }, [code, id]);

  if (hasError) {
    return (
      <div className="glass-card" style={{ borderColor: 'rgba(251, 191, 36, 0.35)', margin: '12px 0' }}>
        <div style={{ fontSize: 12, color: 'var(--warning)', marginBottom: 6, fontStyle: 'italic' }}>
          Diagram preview couldn’t be rendered automatically — diagram source is shown below.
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
EOF

node -e '
const fs = require("fs");

// Make error messages user-friendly in repoLoader.ts
if (fs.existsSync("src/services/repoLoader.ts")) {
  let rl = fs.readFileSync("src/services/repoLoader.ts", "utf8");
  rl = rl.replace(
    /throw new Error\(\s*metaRes\.status === 403[\s\S]*?\);/,
    `throw new Error(
      metaRes.status === 403
        ? "GitHub temporarily limited requests from this connection. Add an optional GitHub Access Token or load a local folder instead."
        : "Could not load that repository. Please check the URL and make sure the repository is public."
    );`
  );
  rl = rl.replace(
    /throw new Error\(`Failed to fetch repo tree \(\$\{treeRes\.status\}\)\.`\);/,
    `throw new Error("Unable to read the repository file list. Please try again in a moment.");`
  );
  fs.writeFileSync("src/services/repoLoader.ts", rl);
}

// Clean model fetcher messages
if (fs.existsSync("src/services/modelFetcher.ts")) {
  let mf = fs.readFileSync("src/services/modelFetcher.ts", "utf8");
  mf = mf.replace(/Failed to fetch Gemini models \(\$\{res\.status\}\)/g, "Could not load Gemini models. Please check your API key.");
  mf = mf.replace(/Failed to fetch Anthropic models \(\$\{res\.status\}\)/g, "Could not load Claude models. Please check your API key.");
  mf = mf.replace(/Failed to fetch Ollama models \(\$\{res\.status\}\)/g, "Could not connect to Ollama on your computer. Make sure Ollama is running.");
  mf = mf.replace(/Failed to fetch OpenRouter models \(\$\{res\.status\}\)/g, "Could not load OpenRouter models.");
  mf = mf.replace(/Failed to fetch \$\{provider\} models \(\$\{res\.status\}\)/g, "Could not load models. Please check your API key.");
  fs.writeFileSync("src/services/modelFetcher.ts", mf);
}
'

cat << 'EOF' > src/App.tsx
import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  ChevronDown,
  FolderOpen,
  GitBranch,
  HelpCircle,
  History,
  KeyRound,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AnalysisMode, LLMProvider, LoadedRepo, ProviderConfig, SavedReport } from './types';
import { loadGitHubRepo, loadLocalFolder } from './services/repoLoader';
import { buildPromptExportBundle, runAnalysis } from './services/llmClient';
import { fetchAvailableModels, PRESET_MODELS } from './services/modelFetcher';
import {
  deleteReportFromDB,
  listReportsFromDB,
  loadProviderConfig,
  saveProviderConfig,
  saveReportToDB,
} from './services/storage';
import { ReportView } from './components/ReportView';

const WELCOME_KEY = 'repolens_welcomed_v1';

export default function App() {
  const [config, setConfig] = useState<ProviderConfig>(() => loadProviderConfig());
  const [githubToken, setGithubToken] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [problem, setProblem] = useState('');
  const [activeProblem, setActiveProblem] = useState('');
  const [mode, setMode] = useState<AnalysisMode>('surface');

  const [showWelcome, setShowWelcome] = useState(() => {
    try {
      return localStorage.getItem(WELCOME_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const [leftWidth, setLeftWidth] = useState(330);
  const [isDragging, setIsDragging] = useState(false);

  const [availableModels, setAvailableModels] = useState<string[]>(
    PRESET_MODELS[loadProviderConfig().provider] || []
  );
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelFetchMsg, setModelFetchMsg] = useState('');
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const comboboxRef = useRef<HTMLDivElement>(null);

  const [repo, setRepo] = useState<LoadedRepo | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [markdown, setMarkdown] = useState('');
  const [exportedPrompt, setExportedPrompt] = useState('');
  const [pastedResponse, setPastedResponse] = useState('');
  const [savedReports, setSavedReports] = useState<SavedReport[]>([]);

  useEffect(() => {
    listReportsFromDB().then(setSavedReports).catch(() => {});
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent) => {
      const clamped = Math.max(260, Math.min(540, e.clientX));
      setLeftWidth(clamped);
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDragging]);

  const dismissWelcome = () => {
    setShowWelcome(false);
    try {
      localStorage.setItem(WELCOME_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const updateConfig = (patch: Partial<ProviderConfig>) => {
    const next = { ...config, ...patch };
    if (patch.provider && patch.provider !== config.provider) {
      const presets = PRESET_MODELS[patch.provider] || [];
      next.model = presets[0] || '';
      setAvailableModels(presets);
      setModelFetchMsg('');
    }
    setConfig(next);
    saveProviderConfig(next);
  };

  const handleFetchModels = async (silent = false) => {
    if (config.provider === 'prompt-export') return;
    setFetchingModels(true);
    setModelFetchMsg('');
    try {
      const list = await fetchAvailableModels(config);
      if (list.length > 0) {
        setAvailableModels(list);
        if (!list.includes(config.model)) {
          updateConfig({ model: list[0] });
        }
        setModelFetchMsg(`${list.length} models ready`);
      } else {
        setModelFetchMsg('No models returned for this key');
      }
    } catch (e: any) {
      if (!silent) setModelFetchMsg(e.message || 'Could not load models');
    } finally {
      setFetchingModels(false);
    }
  };

  useEffect(() => {
    if (config.provider === 'prompt-export') return;
    if (config.provider !== 'ollama' && config.apiKey.trim().length < 12) return;
    const timer = setTimeout(() => {
      handleFetchModels(true);
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.provider, config.apiKey, config.baseUrl]);

  const handleLoadGitHub = async () => {
    setError('');
    setBusy(true);
    try {
      const loaded = await loadGitHubRepo(repoUrl, githubToken, setStatus);
      setRepo(loaded);
      setStatus(`Ready: ${loaded.files.length} source files loaded from ${loaded.name}.`);
    } catch (e: any) {
      setError(e.message || 'Could not load that GitHub repository.');
    } finally {
      setBusy(false);
    }
  };

  const handleLocalFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError('');
    setBusy(true);
    try {
      const loaded = await loadLocalFolder(files, setStatus);
      setRepo(loaded);
      setStatus(`Ready: ${loaded.files.length} source files loaded from ${loaded.name}.`);
    } catch {
      setError('Could not read the selected folder. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setStatus('Analysis stopped.');
  };

  const handleAnalyze = async () => {
    if (!repo) {
      setError('Start by loading a GitHub link or local folder on the left.');
      return;
    }
    if (!problem.trim()) {
      setError('Describe what you want to understand, fix, or build in the box below.');
      return;
    }
    setError('');
    setExportedPrompt('');

    if (config.provider === 'prompt-export') {
      const bundle = buildPromptExportBundle(repo, problem, mode);
      setExportedPrompt(bundle);
      setActiveProblem(problem.trim());
      setStatus('Prompt ready — copy it into ChatGPT or Claude, then paste the reply below.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setActiveProblem(problem.trim());

    try {
      const output = await runAnalysis(repo, problem, mode, config, setStatus, controller.signal);
      setMarkdown(output);
      dismissWelcome();
      const record: SavedReport = {
        id: crypto.randomUUID(),
        repoName: repo.name,
        sourceLabel: repo.sourceLabel,
        problem: problem.trim(),
        mode,
        markdown: output,
        createdAt: Date.now(),
      };
      await saveReportToDB(record);
      setSavedReports(await listReportsFromDB());
      setStatus('Report ready and saved to your Recent Reports.');
    } catch (e: any) {
      if (e.name !== 'AbortError') {
        setError(e.message || 'Something went wrong while generating the report. Please check your API key and model.');
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const handleRenderPasted = async () => {
    if (!pastedResponse.trim()) return;
    setMarkdown(pastedResponse);
    dismissWelcome();
    if (repo) {
      await saveReportToDB({
        id: crypto.randomUUID(),
        repoName: repo.name,
        sourceLabel: repo.sourceLabel,
        problem: problem.trim() || 'Imported Report',
        mode,
        markdown: pastedResponse,
        createdAt: Date.now(),
      });
      setSavedReports(await listReportsFromDB());
    }
  };

  const filteredModels = availableModels.filter((m) =>
    m.toLowerCase().includes((config.model || '').toLowerCase())
  );
  const shownModels = filteredModels.length > 0 ? filteredModels : availableModels;

  return (
    <>
      <div className="ambient-backdrop" />
      <div className="app-shell">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src="./favicon.svg" alt="RepoLens" width={26} height={26} />
            <div>
              <h1 className="brand-title">RepoLens</h1>
              <div className="brand-sub">Understand any codebase and map solutions visually</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {repo && (
              <span className="badge mono" style={{ color: 'var(--accent)' }}>
                {repo.name} • {repo.files.length} files
              </span>
            )}
            <span className="badge" style={{ color: 'var(--success)' }}>
              <ShieldCheck size={13} /> Private & Local
            </span>
            <button
              type="button"
              className="btn"
              style={{ padding: '5px 10px', fontSize: 12 }}
              onClick={() => setShowWelcome((v) => !v)}
            >
              <HelpCircle size={13} /> Guide
            </button>
          </div>
        </header>

        <div className="workspace">
          <aside className="left-pane" style={{ width: leftWidth }}>
            <div className="glass-card">
              <div className="section-kicker">
                <GitBranch size={13} color="var(--accent)" /> 1. Choose Repository
              </div>

              <label className="field-label">Public GitHub Repository Link</label>
              <input
                className="input mono"
                placeholder="https://github.com/username/project"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
              />

              <label className="field-label" style={{ marginTop: 8 }}>
                GitHub Access Token (optional, for higher limits)
              </label>
              <input
                className="input mono"
                type="password"
                placeholder="Optional personal access token"
                value={githubToken}
                onChange={(e) => setGithubToken(e.target.value)}
              />

              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={busy || !repoUrl.trim()}
                  onClick={handleLoadGitHub}
                >
                  Load GitHub
                </button>
                <label className="btn" style={{ flex: 1 }}>
                  <FolderOpen size={14} /> Local Folder
                  <input
                    type="file"
                    hidden
                    multiple
                    {...({ webkitdirectory: '' } as any)}
                    onChange={handleLocalFolder}
                  />
                </label>
              </div>

              {repo && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '9px 10px',
                    borderRadius: 8,
                    background: 'rgba(0,0,0,0.45)',
                    border: '1px solid var(--glass-border)',
                    fontSize: 12,
                  }}
                >
                  <div style={{ fontWeight: 600, color: '#ffffff' }}>
                    {repo.name}{' '}
                    <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                      ({repo.files.length} source files)
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                    Size: ~{repo.estimatedTokens.toLocaleString()} tokens
                    {repo.redactedSecretsCount > 0 &&
                      ` • ${repo.redactedSecretsCount} sensitive keys hidden`}
                  </div>
                  {repo.estimatedTokens > 35000 && (
                    <div style={{ color: 'var(--warning)', marginTop: 4, fontStyle: 'italic' }}>
                      Large project: Quick Scan (Surface Mode) is recommended on free-tier API keys.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="glass-card">
              <div className="section-kicker">
                <KeyRound size={13} color="var(--warning)" /> 2. AI Provider & Model
              </div>

              <label className="field-label">Provider</label>
              <select
                className="select"
                value={config.provider}
                onChange={(e) => updateConfig({ provider: e.target.value as LLMProvider })}
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="groq">Groq (Fast / Free Tier)</option>
                <option value="openrouter">OpenRouter</option>
                <option value="ollama">Local Ollama (Offline / Free)</option>
                <option value="prompt-export">No API Key (Prompt Export for ChatGPT/Claude)</option>
              </select>

              {config.provider !== 'prompt-export' && (
                <>
                  <label className="field-label" style={{ marginTop: 9 }}>
                    {config.provider === 'ollama' ? 'Local Ollama URL' : 'Your API Key (stays on this device)'}
                  </label>
                  {config.provider === 'ollama' ? (
                    <input
                      className="input mono"
                      placeholder="http://localhost:11434"
                      value={config.baseUrl || ''}
                      onChange={(e) => updateConfig({ baseUrl: e.target.value })}
                    />
                  ) : (
                    <input
                      className="input mono"
                      type="password"
                      placeholder="Paste your API key"
                      value={config.apiKey}
                      onChange={(e) => updateConfig({ apiKey: e.target.value })}
                    />
                  )}

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginTop: 9,
                      marginBottom: 4,
                    }}
                  >
                    <label className="field-label" style={{ marginBottom: 0 }}>
                      Model (type or choose)
                    </label>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      disabled={fetchingModels}
                      onClick={() => handleFetchModels(false)}
                    >
                      <RefreshCw size={11} />
                      {fetchingModels ? 'Loading...' : 'Refresh'}
                    </button>
                  </div>

                  <div className="combobox-wrap" ref={comboboxRef}>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <input
                        className="input mono"
                        placeholder="Select or type a model name"
                        value={config.model}
                        onFocus={() => setModelMenuOpen(true)}
                        onChange={(e) => {
                          updateConfig({ model: e.target.value });
                          setModelMenuOpen(true);
                        }}
                      />
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '0 9px' }}
                        onClick={() => setModelMenuOpen((v) => !v)}
                      >
                        <ChevronDown size={14} />
                      </button>
                    </div>

                    {modelMenuOpen && shownModels.length > 0 && (
                      <div className="combobox-menu">
                        {shownModels.map((m) => (
                          <button
                            key={m}
                            type="button"
                            className="combobox-item mono"
                            onClick={() => {
                              updateConfig({ model: m });
                              setModelMenuOpen(false);
                            }}
                          >
                            <span>{m}</span>
                            {m === config.model && (
                              <span style={{ color: 'var(--accent)', fontSize: 11 }}>selected</span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {modelFetchMsg && (
                    <div
                      style={{
                        fontSize: 11.5,
                        fontStyle: 'italic',
                        marginTop: 5,
                        color: modelFetchMsg.includes('ready')
                          ? 'var(--success)'
                          : 'var(--warning)',
                      }}
                    >
                      {modelFetchMsg}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="glass-card" style={{ flex: 1, minHeight: 140 }}>
              <div className="section-kicker">
                <History size={13} color="var(--text-secondary)" /> Recent Reports ({savedReports.length})
              </div>
              {savedReports.length === 0 ? (
                <div style={{ fontSize: 12, fontStyle: 'italic', color: 'var(--text-muted)' }}>
                  Your generated reports will appear here for quick access.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {savedReports.slice(0, 12).map((r) => (
                    <div
                      key={r.id}
                      onClick={() => {
                        setMarkdown(r.markdown);
                        setActiveProblem(r.problem);
                      }}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '7px 9px',
                        borderRadius: 8,
                        background: 'rgba(0,0,0,0.45)',
                        border: '1px solid var(--glass-border)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ overflow: 'hidden' }}>
                        <div
                          style={{
                            fontSize: 12.5,
                            fontWeight: 600,
                            color: '#ffffff',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {r.repoName}
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontStyle: 'italic',
                            color: 'var(--text-muted)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {r.problem}
                        </div>
                      </div>
                      <button
                        className="btn"
                        style={{ padding: 5, flexShrink: 0 }}
                        onClick={async (e) => {
                          e.stopPropagation();
                          await deleteReportFromDB(r.id);
                          setSavedReports(await listReportsFromDB());
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>

          <div
            className={`resizer ${isDragging ? 'active' : ''}`}
            onMouseDown={() => setIsDragging(true)}
            title="Drag to resize sidebar"
          />

          <main className="right-pane">
            <div className="output-scroll">
              <div className="output-inner">
                {showWelcome && (
                  <div
                    className="glass-card"
                    style={{
                      padding: '24px 26px',
                      marginBottom: 20,
                      background: 'rgba(18, 22, 30, 0.7)',
                      borderColor: 'rgba(56, 189, 248, 0.28)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 12,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.09em',
                            color: 'var(--accent)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Sparkles size={13} /> Welcome to RepoLens
                        </div>
                        <h2 style={{ margin: '4px 0 6px', fontSize: 20, fontWeight: 700, color: '#ffffff' }}>
                          Turn any codebase into a clear problem map
                        </h2>
                        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', maxWidth: '64ch' }}>
                          Instead of reading dozens of unfamiliar files manually, give RepoLens a repository and
                          your goal. It scans the codebase and builds a concise, visual breakdown of how everything connects.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: 6 }}
                        onClick={dismissWelcome}
                        title="Dismiss welcome guide"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                        gap: 12,
                        marginTop: 16,
                      }}
                    >
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: 'rgba(0,0,0,0.45)',
                          border: '1px solid var(--glass-border)',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <BookOpen size={14} color="var(--accent)" /> Structured Code Tables
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                          See what each file does, key classes & functions, and exactly which targets to edit for your task.
                        </div>
                      </div>

                      <div
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: 'rgba(0,0,0,0.45)',
                          border: '1px solid var(--glass-border)',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Layers size={14} color="#a78bfa" /> Mind Maps & Flow Diagrams
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                          Compare current vs. proposed flows visually and export the full report as Markdown (<code>.md</code>).
                        </div>
                      </div>

                      <div
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: 'rgba(0,0,0,0.45)',
                          border: '1px solid var(--glass-border)',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <ShieldCheck size={14} color="var(--success)" /> Private & Flexible
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                          Your API keys never leave your browser, sensitive tokens are masked, or use Prompt Export without any API key.
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        marginTop: 16,
                        paddingTop: 14,
                        borderTop: '1px solid var(--glass-border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 12,
                      }}
                    >
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        <strong style={{ color: '#ffffff' }}>Where to start:</strong>{' '}
                        1. Load a repo on the left → 2. Pick a provider & model → 3. Describe your task below and click{' '}
                        <strong style={{ color: 'var(--accent)' }}>Analyze</strong>.
                      </div>
                      <button type="button" className="btn btn-primary" onClick={dismissWelcome}>
                        Got it, let’s start
                      </button>
                    </div>
                  </div>
                )}

                {!showWelcome && !markdown && !exportedPrompt && (
                  <div
                    className="glass-card"
                    style={{
                      padding: '44px 32px',
                      marginTop: 28,
                      textAlign: 'center',
                      background: 'rgba(14, 14, 18, 0.44)',
                    }}
                  >
                    <Sparkles size={28} color="var(--accent)" style={{ marginBottom: 10 }} />
                    <h2 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700, color: '#ffffff' }}>
                      Ready when you are
                    </h2>
                    <p
                      style={{
                        margin: '0 auto',
                        maxWidth: '52ch',
                        fontSize: 14,
                        fontStyle: 'italic',
                        color: 'var(--text-muted)',
                      }}
                    >
                      Load a public GitHub link or local folder on the left, then describe what you want to inspect or build below.
                    </p>
                  </div>
                )}

                {exportedPrompt && (
                  <div className="glass-card" style={{ marginBottom: 18 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <div>
                        <strong style={{ fontSize: 15, color: '#ffffff' }}>
                          Prompt Export Bundle
                        </strong>
                        <div style={{ fontSize: 12, fontStyle: 'italic', color: 'var(--text-muted)' }}>
                          Copy into ChatGPT or Claude, then paste the response below to render diagrams and tables
                        </div>
                      </div>
                      <button
                        className="btn btn-primary"
                        onClick={() => navigator.clipboard.writeText(exportedPrompt)}
                      >
                        Copy Prompt
                      </button>
                    </div>
                    <textarea className="textarea mono" rows={6} readOnly value={exportedPrompt} />
                    <div style={{ marginTop: 12 }}>
                      <label className="field-label">Paste AI Response Here to Render</label>
                      <textarea
                        className="textarea"
                        rows={4}
                        placeholder="Paste the Markdown response from ChatGPT or Claude..."
                        value={pastedResponse}
                        onChange={(e) => setPastedResponse(e.target.value)}
                      />
                      <button className="btn" style={{ marginTop: 8 }} onClick={handleRenderPasted}>
                        Render Report
                      </button>
                    </div>
                  </div>
                )}

                {markdown && (
                  <ReportView
                    markdown={markdown}
                    repoName={repo?.name || 'Saved Report'}
                    problemTitle={activeProblem}
                  />
                )}
              </div>
            </div>

            <div className="composer-dock">
              <div className="composer-box">
                {(status || error) && (
                  <div
                    style={{
                      fontSize: 12.5,
                      marginBottom: 8,
                      color: error ? 'var(--danger)' : 'var(--accent)',
                      fontStyle: 'italic',
                    }}
                  >
                    {error || status}
                  </div>
                )}

                <textarea
                  className="composer-textarea"
                  placeholder="Describe the bug, feature, or architecture question you want mapped across this codebase..."
                  value={problem}
                  onChange={(e) => setProblem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (!busy) handleAnalyze();
                    }
                  }}
                />

                <div className="composer-footer">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div className="mode-pills">
                      <button
                        type="button"
                        className={`mode-pill ${mode === 'surface' ? 'active' : ''}`}
                        onClick={() => setMode('surface')}
                      >
                        Quick Scan
                      </button>
                      <button
                        type="button"
                        className={`mode-pill ${mode === 'full' ? 'active' : ''}`}
                        onClick={() => setMode('full')}
                      >
                        Deep Read
                      </button>
                    </div>

                    <span style={{ fontSize: 12, fontStyle: 'italic', color: 'var(--text-muted)' }}>
                      {mode === 'surface'
                        ? 'Fast overview using code structure & key files'
                        : 'Reads all source files in full'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {config.model && config.provider !== 'prompt-export' && (
                      <span className="badge mono" style={{ color: 'var(--text-secondary)' }}>
                        {config.model}
                      </span>
                    )}
                    {busy ? (
                      <button className="btn btn-danger" onClick={handleStop}>
                        <Square size={13} /> Stop
                      </button>
                    ) : (
                      <button
                        className="btn btn-primary"
                        style={{ borderRadius: 999, padding: '8px 16px' }}
                        onClick={handleAnalyze}
                      >
                        <ArrowUp size={15} /> Analyze
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
EOF

npm run build
