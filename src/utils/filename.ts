/** Windows/Chrome downloads reject `: * ? " < > |` and `@` in some paths. */
export function safeFilePart(raw: string, max = 60): string {
  const cleaned = (raw || 'chat')
    .replace(/[<>:"/\\|?*@#]+/g, '-')
    // eslint-disable-next-line no-control-regex -- strip control chars from file names
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return (cleaned || 'chat').slice(0, max);
}

export function archiveExportName(label?: string, conversationId?: string, ext: 'jsonl' | 'pdf' = 'jsonl'): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = safeFilePart(label || conversationId || 'all');
  return `teams-archive-${name}-${stamp}.${ext}`;
}

export function archiveJsonlName(label?: string, conversationId?: string): string {
  return archiveExportName(label, conversationId, 'jsonl');
}
