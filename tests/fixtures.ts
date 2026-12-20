import type { ConversationKind, ExportMessage } from '../src/types/shared';
import type { ArchivedMessage } from '../src/types/archive';
import { toArchivedMessage } from '../src/archive/normalize';

export const CHAT = { id: '19:abc@unq.gbl.spaces', name: 'Nhóm dự án', kind: 'group' as ConversationKind };
export const CHANNEL = { id: '19:general@thread.tacv2', name: 'General', kind: 'channel' as ConversationKind };

export function msg(
  raw: ExportMessage,
  conv: { id: string; name: string; kind: ConversationKind } = CHAT,
): ArchivedMessage {
  const m = toArchivedMessage(raw, conv);
  if (!m) throw new Error(`fixture without id: ${JSON.stringify(raw)}`);
  return m;
}
