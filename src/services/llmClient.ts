import type { AnalysisMode, LoadedRepo, ProviderConfig, RepoFile } from '../types';
import { buildVerifiedSymbolIndex } from './symbolExtractor';

const REPORT_FORMAT_SPEC = `
STRICT OUTPUT RULES:
- Be concise and direct. No filler paragraphs.
- Only cite file paths, classes, and symbols present in the provided repo context.
- Follow this exact Markdown structure:

## 1. Problem Summary
(2-4 tight bullet points summarizing the problem and goal)

## 2. How It Reflects on Current Codebase
| Area / Module | Current Behavior | Friction / Impact on Problem |
|---|---|---|

## 3. File Structure & Contents
| File | Purpose | Key Classes / Symbols | Key Dependencies |
|---|---|---|---|

## 4. Target Files & Classes
| Priority | File | Target Class / Function | Required Change |
|---|---|---|---|

## 5. Architecture Mind Map & Flow Comparison
Include TWO valid Mermaid code blocks (\`\`\`mermaid):
1. A \`mindmap\` or \`flowchart LR\` showing how components connect for this problem.
2. A \`flowchart TD\` comparing **Current Flow vs. Target Flow**.
(Keep Mermaid node IDs alphanumeric without spaces or special chars inside brackets.)
`;

export async function callLLM(
  config: ProviderConfig,
  systemPrompt: string,
  userPrompt: string,
  signal?: AbortSignal
): Promise<string> {
  const { provider, apiKey, model, baseUrl } = config;

  if (provider === 'gemini') {
    if (!apiKey) throw new Error('Gemini API key is required.');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model || 'gemini-2.5-flash'
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.2 },
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Gemini error (${res.status})`);
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  if (provider === 'anthropic') {
    if (!apiKey) throw new Error('Anthropic API key is required.');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: model || 'claude-3-5-sonnet-latest',
        max_tokens: 4096,
        temperature: 0.2,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Anthropic error (${res.status})`);
    return data.content?.[0]?.text || '';
  }

  const endpoints: Record<string, string> = {
    openai: 'https://api.openai.com/v1/chat/completions',
    groq: 'https://api.groq.com/openai/v1/chat/completions',
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    ollama: `${(baseUrl || 'http://localhost:11434').replace(/\/$/, '')}/v1/chat/completions`,
  };
  const endpoint = endpoints[provider];
  if (provider !== 'ollama' && !apiKey) {
    throw new Error(`${provider} API key is required.`);
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify({
      model: model || (provider === 'ollama' ? 'llama3.1' : 'gpt-4o-mini'),
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `${provider} error (${res.status})`);
  return data.choices?.[0]?.message?.content || '';
}

function rankFilesByProblem(files: RepoFile[], problem: string): RepoFile[] {
  const keywords = problem
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((w) => w.length > 2);

  return [...files].sort((a, b) => {
    const score = (f: RepoFile) => {
      const hay = (f.path + '\n' + f.content.slice(0, 1500)).toLowerCase();
      return keywords.reduce((acc, k) => acc + (hay.includes(k) ? 1 : 0), 0);
    };
    return score(b) - score(a);
  });
}

function buildFilesBlock(files: RepoFile[], maxCharsPerFile = 8000): string {
  return files
    .map((f) => {
      const body =
        f.content.length > maxCharsPerFile
          ? f.content.slice(0, maxCharsPerFile) + '\n/* ...truncated... */'
          : f.content;
      return `--- FILE: ${f.path} ---\n${body}`;
    })
    .join('\n\n');
}

export function buildPromptExportBundle(
  repo: LoadedRepo,
  problem: string,
  mode: AnalysisMode
): string {
  const symbolIndex = buildVerifiedSymbolIndex(repo.files);
  const selected =
    mode === 'surface' ? rankFilesByProblem(repo.files, problem).slice(0, 12) : repo.files;

  return `${REPORT_FORMAT_SPEC}

PROBLEM STATEMENT:
${problem}

VERIFIED REPO SYMBOL MAP (${repo.files.length} files):
${symbolIndex}

SOURCE FILES (${mode.toUpperCase()} MODE):
${buildFilesBlock(selected, mode === 'surface' ? 4000 : 8000)}
`;
}

export async function runAnalysis(
  repo: LoadedRepo,
  problem: string,
  mode: AnalysisMode,
  config: ProviderConfig,
  onProgress?: (msg: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const symbolIndex = buildVerifiedSymbolIndex(repo.files);

  if (mode === 'surface') {
    onProgress?.('Surface Mode: analyzing symbol map + top relevant files...');
    const topFiles = rankFilesByProblem(repo.files, problem).slice(0, 12);
    const userPrompt = `PROBLEM STATEMENT:\n${problem}\n\nVERIFIED SYMBOL MAP:\n${symbolIndex}\n\nTOP RELEVANT FILES:\n${buildFilesBlock(topFiles, 5000)}`;
    return callLLM(config, REPORT_FORMAT_SPEC, userPrompt, signal);
  }

  const totalChars = repo.files.reduce((s, f) => s + f.size, 0);
  if (totalChars <= 140_000) {
    onProgress?.(`Full Read Mode: sending all ${repo.files.length} files in 1 pass...`);
    const userPrompt = `PROBLEM STATEMENT:\n${problem}\n\nVERIFIED SYMBOL MAP:\n${symbolIndex}\n\nALL SOURCE FILES:\n${buildFilesBlock(repo.files, 12000)}`;
    return callLLM(config, REPORT_FORMAT_SPEC, userPrompt, signal);
  }

  const chunks: RepoFile[][] = [];
  let current: RepoFile[] = [];
  let currentSize = 0;

  for (const f of repo.files) {
    if (currentSize + f.size > 90_000 && current.length > 0) {
      chunks.push(current);
      current = [];
      currentSize = 0;
    }
    current.push(f);
    currentSize += f.size;
  }
  if (current.length > 0) chunks.push(current);

  const summaries: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    onProgress?.(`Full Read Mode: scanning batch ${i + 1}/${chunks.length}...`);
    const batchPrompt = `PROBLEM:\n${problem}\n\nExtract concise bullet notes per file: role, key classes/functions, and whether it relates to the problem.\n\n${buildFilesBlock(chunks[i], 10000)}`;
    const notes = await callLLM(
      config,
      'You are a concise code analyzer. List exact file paths, roles, classes, and problem relevance.',
      batchPrompt,
      signal
    );
    summaries.push(`### Batch ${i + 1}\n${notes}`);
  }

  onProgress?.('Synthesizing final curated report...');
  const finalPrompt = `PROBLEM STATEMENT:\n${problem}\n\nVERIFIED SYMBOL MAP:\n${symbolIndex}\n\nFULL CODEBASE BATCH NOTES:\n${summaries.join('\n\n')}`;
  return callLLM(config, REPORT_FORMAT_SPEC, finalPrompt, signal);
}
