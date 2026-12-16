import type { LoadedRepo, RepoFile } from '../types';

const IGNORED_DIRS = [
  '.git/',
  'node_modules/',
  'dist/',
  'build/',
  '.next/',
  '.nuxt/',
  'venv/',
  '.venv/',
  '__pycache__/',
  'target/',
  'vendor/',
  '.idea/',
  '.vscode/',
];

const IGNORED_FILES = [
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'Cargo.lock',
  'poetry.lock',
];

const BINARY_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'svg', 'pdf', 'zip', 'tar',
  'gz', 'woff', 'woff2', 'ttf', 'eot', 'mp4', 'mp3', 'exe', 'dll', 'so',
  'dylib', 'wasm', 'pyc', 'class', 'jar', 'lock',
]);

const SECRET_PATTERNS: RegExp[] = [
  /sk-[a-zA-Z0-9_-]{20,}/g,
  /ghp_[a-zA-Z0-9]{30,}/g,
  /github_pat_[a-zA-Z0-9_]{30,}/g,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /(api[_-]?key|secret|token|password)\s*[:=]\s*['"][^'"\n]{8,}['"]/gi,
];

function shouldSkipPath(path: string): boolean {
  const norm = path.replace(/^\/+/, '');
  if (IGNORED_DIRS.some((d) => norm.startsWith(d) || norm.includes('/' + d))) {
    return true;
  }
  const base = norm.split('/').pop() || '';
  if (IGNORED_FILES.includes(base)) return true;
  if (base.startsWith('.env') || base.endsWith('.pem') || base.endsWith('.key')) {
    return true;
  }
  const ext = base.includes('.') ? base.split('.').pop()!.toLowerCase() : '';
  return BINARY_EXTS.has(ext);
}

function detectLanguage(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    ts: 'TypeScript',
    tsx: 'TypeScript/React',
    js: 'JavaScript',
    jsx: 'JavaScript/React',
    py: 'Python',
    go: 'Go',
    rs: 'Rust',
    java: 'Java',
    kt: 'Kotlin',
    cs: 'C#',
    cpp: 'C++',
    c: 'C',
    rb: 'Ruby',
    php: 'PHP',
    sql: 'SQL',
    md: 'Markdown',
    json: 'JSON',
    yaml: 'YAML',
    yml: 'YAML',
    css: 'CSS',
    html: 'HTML',
  };
  return map[ext] || ext.toUpperCase() || 'Text';
}

function redactSecrets(text: string): { clean: string; count: number } {
  let clean = text;
  let count = 0;
  for (const regex of SECRET_PATTERNS) {
    clean = clean.replace(regex, () => {
      count += 1;
      return '[REDACTED_SECRET]';
    });
  }
  return { clean, count };
}

export function parseGitHubUrl(url: string): { owner: string; repo: string } {
  const match = url.trim().match(/github\.com\/([^/]+)\/([^/#?]+)/i);
  if (!match) throw new Error('Invalid GitHub repository URL.');
  return { owner: match[1], repo: match[2].replace(/\.git$/, '') };
}

export async function loadGitHubRepo(
  repoUrl: string,
  githubToken?: string,
  onProgress?: (msg: string) => void
): Promise<LoadedRepo> {
  const { owner, repo } = parseGitHubUrl(repoUrl);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (githubToken?.trim()) {
    headers.Authorization = `Bearer ${githubToken.trim()}`;
  }

  onProgress?.(`Fetching metadata for ${owner}/${repo}...`);
  const metaRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (!metaRes.ok) {
    throw new Error(
      metaRes.status === 403
        ? 'GitHub rate limit reached (60/hr unauthenticated). Add an optional free GitHub Token or load a local folder.'
        : `GitHub API error (${metaRes.status}). Make sure the repo is public.`
    );
  }
  const meta = await metaRes.json();
  const branch = meta.default_branch || 'main';

  onProgress?.(`Fetching file tree (${branch})...`);
  const treeRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
    { headers }
  );
  if (!treeRes.ok) throw new Error(`Failed to fetch repo tree (${treeRes.status}).`);
  const treeData = await treeRes.json();

  const blobs = (treeData.tree || []).filter(
    (item: { type: string; path: string; size?: number }) =>
      item.type === 'blob' && (item.size || 0) <= 200_000
  );

  const candidates = blobs.filter((b: { path: string }) => !shouldSkipPath(b.path));
  const skippedCount = blobs.length - candidates.length;

  const files: RepoFile[] = [];
  let redactedSecretsCount = 0;

  const capped = candidates.slice(0, 150);
  for (let i = 0; i < capped.length; i += 10) {
    const batch = capped.slice(i, i + 10);
    onProgress?.(`Downloading files (${Math.min(i + 10, capped.length)}/${capped.length})...`);
    const results = await Promise.all(
      batch.map(async (item: { path: string }) => {
        const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${item.path}`;
        const res = await fetch(rawUrl);
        if (!res.ok) return null;
        const rawText = await res.text();
        const { clean, count } = redactSecrets(rawText);
        redactedSecretsCount += count;
        return {
          path: item.path,
          content: clean,
          size: clean.length,
          language: detectLanguage(item.path),
          redactedCount: count,
        } satisfies RepoFile;
      })
    );
    results.forEach((f) => f && files.push(f));
  }

  const totalChars = files.reduce((sum, f) => sum + f.size, 0);
  return {
    name: `${owner}/${repo}`,
    source: 'github',
    sourceLabel: repoUrl,
    files,
    skippedCount: skippedCount + Math.max(0, candidates.length - capped.length),
    redactedSecretsCount,
    estimatedTokens: Math.ceil(totalChars / 4),
  };
}

export async function loadLocalFolder(
  fileList: FileList,
  onProgress?: (msg: string) => void
): Promise<LoadedRepo> {
  const allFiles = Array.from(fileList);
  const rootName = allFiles[0]?.webkitRelativePath.split('/')[0] || 'local-project';

  const files: RepoFile[] = [];
  let skippedCount = 0;
  let redactedSecretsCount = 0;

  for (let i = 0; i < allFiles.length; i++) {
    const file = allFiles[i];
    const relPath = file.webkitRelativePath.replace(/^[^/]+\//, '') || file.name;

    if (file.size > 200_000 || shouldSkipPath(relPath)) {
      skippedCount++;
      continue;
    }

    if (i % 25 === 0) {
      onProgress?.(`Reading local files (${i + 1}/${allFiles.length})...`);
    }

    const rawText = await file.text();
    if (rawText.includes('\u0000')) {
      skippedCount++;
      continue;
    }

    const { clean, count } = redactSecrets(rawText);
    redactedSecretsCount += count;

    files.push({
      path: relPath,
      content: clean,
      size: clean.length,
      language: detectLanguage(relPath),
      redactedCount: count,
    });
  }

  const totalChars = files.reduce((sum, f) => sum + f.size, 0);
  return {
    name: rootName,
    source: 'local',
    sourceLabel: `Local: ${rootName}`,
    files,
    skippedCount,
    redactedSecretsCount,
    estimatedTokens: Math.ceil(totalChars / 4),
  };
}
