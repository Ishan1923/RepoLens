import type { FileSymbolSummary, RepoFile } from '../types';

function uniq(arr: string[]): string[] {
  return Array.from(new Set(arr)).slice(0, 20);
}

export function extractFileSymbols(file: RepoFile): FileSymbolSummary {
  const text = file.content;
  const lines = text.split('\n').length;

  const classes: string[] = [];
  const functions: string[] = [];
  const imports: string[] = [];

  let m: RegExpExecArray | null;

  const classRx = /\b(?:class|interface|struct|enum|type)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
  while ((m = classRx.exec(text)) !== null) classes.push(m[1]);

  const fnRx =
    /\b(?:export\s+(?:async\s+)?)?(?:function|def|func|fn)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  while ((m = fnRx.exec(text)) !== null) functions.push(m[1]);

  const arrowRx = /\b(?:export\s+)?const\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s+)?\(/g;
  while ((m = arrowRx.exec(text)) !== null) functions.push(m[1]);

  const impRx = /(?:from\s+['"]([^'"]+)['"]|require\(['"]([^'"]+)['"]\)|^\s*import\s+([^\s;]+))/gm;
  while ((m = impRx.exec(text)) !== null) {
    imports.push(m[1] || m[2] || m[3]);
  }

  return {
    path: file.path,
    language: file.language,
    classes: uniq(classes),
    functions: uniq(functions),
    imports: uniq(imports),
    lines,
  };
}

export function buildVerifiedSymbolIndex(files: RepoFile[]): string {
  return files
    .map((f) => {
      const s = extractFileSymbols(f);
      const parts = [
        `[${s.path}] (${s.language}, ${s.lines}L)`,
        s.classes.length ? `classes/types: ${s.classes.join(', ')}` : '',
        s.functions.length ? `funcs: ${s.functions.join(', ')}` : '',
        s.imports.length ? `imports: ${s.imports.join(', ')}` : '',
      ].filter(Boolean);
      return parts.join(' | ');
    })
    .join('\n');
}
