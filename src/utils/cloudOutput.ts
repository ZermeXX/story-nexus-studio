export type OutputProvider = 'drive' | 'blomp';
export function cloudOutputInputs(provider: OutputProvider, path: string): Record<string, string> {
  if (provider === 'drive') return {};
  if (provider !== 'blomp' || path.length > 240 || !/^[A-Za-z0-9 _./@+-]+$/.test(path) || path.split('/').length < 2 || path.split('/').some(p => !p || p === '.' || p === '..' || p.trim() !== p)) {
    throw new Error('Укажите корректный Bucket/Folder для Blomp (без начального /, .. и двоеточий).');
  }
  return { output_provider: 'blomp', output_path: path, output_required_bytes: '0' };
}
