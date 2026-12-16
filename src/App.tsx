import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  FolderOpen,
  GitBranch,
  History,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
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

export default function App() {
  const [config, setConfig] = useState<ProviderConfig>(() => loadProviderConfig());
  const [githubToken, setGithubToken] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [problem, setProblem] = useState('');
  const [activeProblem, setActiveProblem] = useState('');
  const [mode, setMode] = useState<AnalysisMode>('surface');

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
        setModelFetchMsg(`${list.length} models loaded for this key`);
      } else {
        setModelFetchMsg('No compatible models returned');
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
      setStatus(
        `Loaded ${loaded.files.length} files (~${loaded.estimatedTokens.toLocaleString()} tokens).`
      );
    } catch (e: any) {
      setError(e.message || 'Failed to load GitHub repo.');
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
      setStatus(
        `Loaded ${loaded.files.length} files (~${loaded.estimatedTokens.toLocaleString()} tokens).`
      );
    } catch (e: any) {
      setError(e.message || 'Failed to read local folder.');
    } finally {
      setBusy(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setStatus('Analysis cancelled.');
  };

  const handleAnalyze = async () => {
    if (!repo || !problem.trim()) {
      setError('Load a repository on the left and type your problem statement below.');
      return;
    }
    setError('');
    setExportedPrompt('');

    if (config.provider === 'prompt-export') {
      const bundle = buildPromptExportBundle(repo, problem, mode);
      setExportedPrompt(bundle);
      setActiveProblem(problem.trim());
      setStatus('Prompt bundle ready. Copy into ChatGPT Plus / Claude Pro, then paste response.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setActiveProblem(problem.trim());

    try {
      const output = await runAnalysis(repo, problem, mode, config, setStatus, controller.signal);
      setMarkdown(output);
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
      setStatus('Report generated & saved locally.');
    } catch (e: any) {
      if (e.name !== 'AbortError') {
        setError(e.message || 'Analysis failed.');
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const handleRenderPasted = async () => {
    if (!pastedResponse.trim()) return;
    setMarkdown(pastedResponse);
    if (repo) {
      await saveReportToDB({
        id: crypto.randomUUID(),
        repoName: repo.name,
        sourceLabel: repo.sourceLabel,
        problem: problem.trim() || 'Manual Prompt Import',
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
              <div className="brand-sub">Codebase Problem Mapper & MindMap • Local-First BYOK</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {repo && (
              <span className="badge mono" style={{ color: 'var(--accent)' }}>
                {repo.name} • {repo.files.length} files
              </span>
            )}
            <span className="badge" style={{ color: 'var(--success)' }}>
              <ShieldCheck size={13} /> Keys stay on device
            </span>
          </div>
        </header>

        <div className="workspace">
          <aside className="left-pane" style={{ width: leftWidth }}>
            <div className="glass-card">
              <div className="section-kicker">
                <GitBranch size={13} color="var(--accent)" /> 1. Repository Source
              </div>

              <label className="field-label">Public GitHub URL</label>
              <input
                className="input mono"
                placeholder="https://github.com/owner/repo"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
              />

              <label className="field-label" style={{ marginTop: 8 }}>
                GitHub PAT (optional, avoids 60/hr limit)
              </label>
              <input
                className="input mono"
                type="password"
                placeholder="github_pat_..."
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
                      ({repo.files.length} files)
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                    Est. ~{repo.estimatedTokens.toLocaleString()} tokens • Skipped{' '}
                    {repo.skippedCount} • Redacted {repo.redactedSecretsCount} secrets
                  </div>
                  {repo.estimatedTokens > 35000 && (
                    <div style={{ color: 'var(--warning)', marginTop: 4, fontStyle: 'italic' }}>
                      Large repo: free-tier keys may hit limits in Full Read mode.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="glass-card">
              <div className="section-kicker">
                <KeyRound size={13} color="var(--warning)" /> 2. LLM & Model (BYOK)
              </div>

              <label className="field-label">Provider</label>
              <select
                className="select"
                value={config.provider}
                onChange={(e) => updateConfig({ provider: e.target.value as LLMProvider })}
              >
                <option value="gemini">Google Gemini API</option>
                <option value="openai">OpenAI API</option>
                <option value="anthropic">Anthropic Claude API</option>
                <option value="groq">Groq (Free Tier / Fast)</option>
                <option value="openrouter">OpenRouter</option>
                <option value="ollama">Local Ollama (Free / Offline)</option>
                <option value="prompt-export">No-API / Prompt Export (Plus Web)</option>
              </select>

              {config.provider !== 'prompt-export' && (
                <>
                  <label className="field-label" style={{ marginTop: 9 }}>
                    {config.provider === 'ollama' ? 'Ollama Base URL' : 'API Key (local only)'}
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
                      placeholder="Paste API key to load models..."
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
                      Model (type or select)
                    </label>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      disabled={fetchingModels}
                      onClick={() => handleFetchModels(false)}
                    >
                      <RefreshCw size={11} />
                      {fetchingModels ? 'Loading...' : 'Fetch'}
                    </button>
                  </div>

                  <div className="combobox-wrap" ref={comboboxRef}>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <input
                        className="input mono"
                        placeholder="Type or choose model..."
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
                              <span style={{ color: 'var(--accent)', fontSize: 11 }}>active</span>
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
                        color: modelFetchMsg.includes('models loaded')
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
                <History size={13} color="var(--text-secondary)" /> Saved Reports ({savedReports.length})
              </div>
              {savedReports.length === 0 ? (
                <div style={{ fontSize: 12, fontStyle: 'italic', color: 'var(--text-muted)' }}>
                  Your generated reports are saved locally in IndexedDB.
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
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {r.repoName}
                        </div>
                        <div style={{ fontSize: 11.5, fontStyle: 'italic', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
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
                {!markdown && !exportedPrompt && (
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
                      Map any codebase around your problem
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
                      Load a public GitHub repository or local folder on the left, choose your model,
                      and describe your bug, upgrade, or architecture question in the chatbox below.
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
                          Copy into ChatGPT Plus / Claude Pro, then paste the reply below to render Mermaid & tables
                        </div>
                      </div>
                      <button
                        className="btn btn-primary"
                        onClick={() => navigator.clipboard.writeText(exportedPrompt)}
                      >
                        Copy Prompt (~{Math.ceil(exportedPrompt.length / 4).toLocaleString()} tokens)
                      </button>
                    </div>
                    <textarea className="textarea mono" rows={6} readOnly value={exportedPrompt} />
                    <div style={{ marginTop: 12 }}>
                      <label className="field-label">Paste AI Markdown Output to Render</label>
                      <textarea
                        className="textarea"
                        rows={4}
                        placeholder="Paste Markdown + Mermaid output here..."
                        value={pastedResponse}
                        onChange={(e) => setPastedResponse(e.target.value)}
                      />
                      <button className="btn" style={{ marginTop: 8 }} onClick={handleRenderPasted}>
                        Render Report & Save Locally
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
                  placeholder="Describe the problem, upgrade goal, or flow you want mapped across this codebase... (Enter to generate, Shift+Enter for new line)"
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
                        Surface Mode
                      </button>
                      <button
                        type="button"
                        className={`mode-pill ${mode === 'full' ? 'active' : ''}`}
                        onClick={() => setMode('full')}
                      >
                        Full Read Mode
                      </button>
                    </div>

                    <span style={{ fontSize: 12, fontStyle: 'italic', color: 'var(--text-muted)' }}>
                      {mode === 'surface'
                        ? 'Symbol map + top relevant files (token-safe)'
                        : 'Reads all filtered source files in batches'}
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
