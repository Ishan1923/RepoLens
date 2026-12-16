export type LLMProvider =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'openrouter'
  | 'ollama'
  | 'prompt-export';

export type AnalysisMode = 'surface' | 'full';

export interface ProviderConfig {
  provider: LLMProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface RepoFile {
  path: string;
  content: string;
  size: number;
  language: string;
  redactedCount: number;
}

export interface FileSymbolSummary {
  path: string;
  language: string;
  classes: string[];
  functions: string[];
  imports: string[];
  lines: number;
}

export interface LoadedRepo {
  name: string;
  source: 'github' | 'local';
  sourceLabel: string;
  files: RepoFile[];
  skippedCount: number;
  redactedSecretsCount: number;
  estimatedTokens: number;
}

export interface SavedReport {
  id: string;
  repoName: string;
  sourceLabel: string;
  problem: string;
  mode: AnalysisMode;
  markdown: string;
  createdAt: number;
}
