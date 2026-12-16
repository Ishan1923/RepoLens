import type { LLMProvider, ProviderConfig } from '../types';

export const PRESET_MODELS: Record<LLMProvider, string[]> = {
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'o3-mini', 'gpt-4.1-mini'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'],
  openrouter: ['anthropic/claude-3.5-sonnet', 'google/gemini-2.5-flash', 'openai/gpt-4o-mini'],
  ollama: ['llama3.1', 'qwen2.5-coder', 'deepseek-r1'],
  'prompt-export': [],
};

export async function fetchAvailableModels(config: ProviderConfig): Promise<string[]> {
  const { provider, apiKey, baseUrl } = config;
  const key = apiKey.trim();

  if (provider === 'prompt-export') return [];

  if (provider === 'gemini') {
    if (!key) throw new Error('Enter your Gemini API key first.');
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Failed to fetch Gemini models (${res.status})`);
    const models: string[] = (data.models || [])
      .filter((m: any) =>
        Array.isArray(m.supportedGenerationMethods)
          ? m.supportedGenerationMethods.includes('generateContent')
          : true
      )
      .map((m: any) => String(m.name || '').replace(/^models\//, ''))
      .filter(Boolean);
    return Array.from(new Set(models));
  }

  if (provider === 'anthropic') {
    if (!key) throw new Error('Enter your Anthropic API key first.');
    const res = await fetch('https://api.anthropic.com/v1/models', {
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Failed to fetch Anthropic models (${res.status})`);
    return (data.data || []).map((m: any) => m.id).filter(Boolean);
  }

  if (provider === 'ollama') {
    const base = (baseUrl || 'http://localhost:11434').replace(/\/$/, '');
    const res = await fetch(`${base}/api/tags`);
    const data = await res.json();
    if (!res.ok) throw new Error(`Failed to fetch Ollama models (${res.status})`);
    return (data.models || []).map((m: any) => m.name).filter(Boolean);
  }

  if (provider === 'openrouter') {
    const headers: Record<string, string> = {};
    if (key) headers.Authorization = `Bearer ${key}`;
    const res = await fetch('https://openrouter.ai/api/v1/models', { headers });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Failed to fetch OpenRouter models (${res.status})`);
    return (data.data || []).map((m: any) => m.id).filter(Boolean);
  }

  if (!key) throw new Error(`Enter your ${provider} API key first.`);
  const url =
    provider === 'groq'
      ? 'https://api.groq.com/openai/v1/models'
      : 'https://api.openai.com/v1/models';

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${key}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `Failed to fetch ${provider} models (${res.status})`);

  let ids: string[] = (data.data || []).map((m: any) => m.id).filter(Boolean);
  if (provider === 'openai') {
    ids = ids
      .filter((id) => /^(gpt-|o1|o3|o4|chatgpt-)/.test(id))
      .sort((a, b) => b.localeCompare(a));
  }
  return Array.from(new Set(ids));
}
