// SWA-4.1 wire types — exact mirror of shared/protocol.ts (read-only contract).
export type Field = 'facts' | 'origin' | 'location' | 'division' | 'pending' | 'next' | 'notes';
export type Category = '企业制度' | '现场记录' | '分工材料' | '其他资料';

export interface Context {
  kind: 'query' | 'inspection';
  enterprise_id: string | null;
  case_id: string | null;
  item_id: string | null;
  condition_version: string | null;
}

export interface Capabilities {
  contract: 'SWA-4.1';
  mode: 'live' | 'fixture';
  local_ready: boolean;
  features: {
    attachments: boolean;
    draft: boolean;
    word: boolean;
    office: boolean;
    images: boolean;
  };
}

export interface Result {
  kind:
    | 'answer'
    | 'quote'
    | 'compare'
    | 'clarify'
    | 'missing'
    | 'draft'
    | 'exported'
    | 'stopped'
    | 'failed';
  warnings: string[];
  options?: { label: string; question: string }[];
  export_number?: number;
}

export interface Message {
  role: 'user' | 'assistant';
  text: string;
  time: string;
  refs: string[];
  client_turn_id: string;
  result?: Result;
  interrupted?: boolean;
}

export interface Ref {
  ref: string;
  title: string;
  category: string;
  version: string;
  location: string;
  quote: string;
  valid: boolean;
  grade: 'full' | 'excerpt' | 'clue' | 'unavailable';
  source_id?: string;
  sha256?: string;
  restriction?: string;
  /** Optional display fields agreed in Task 01 (backward-compatible extension; shared protocol unchanged) */
  location_summary?: string;
  location_count?: number;
}

export interface Attachment {
  id: string;
  name: string;
  category: Category;
  status: string;
  message: string;
  version: string;
  count: number;
}

export interface TaskBrief {
  id: string;
  name: string;
  updated: string;
}

export interface Task extends TaskBrief {
  context: Context;
  rev: number;
  busy: boolean;
  progress: string;
  error: string;
  warnings: string[];
  messages: Message[];
  refs: Ref[];
  draft: Record<Field, string>;
  confirmed: Field[];
  proposals: Partial<Record<Field, string>>;
  attachments: Attachment[];
  versions: { number: number; label: string; created: string }[];
  exports: { number: number; filename: string; exact: boolean; sha256?: string }[];
}

export interface State {
  tasks: TaskBrief[];
  task: Task | null;
  library?: { total: number; readable: number };
}

export interface Mutation {
  task: string;
  rev: number;
}

export interface Ask extends Mutation {
  client_turn_id: string;
  question: string;
  model: 'local';
  public: boolean;
  allow_draft: boolean;
  draft_fields: Field[];
  allow_export: boolean;
}

export type ApiError = { error: string; code?: string };

export const SWA_CONTRACT_VERSION = 'SWA-4.1' as const;

export const SWA_FIELDS: Field[] = [
  'facts',
  'origin',
  'location',
  'division',
  'pending',
  'next',
  'notes',
];

export const SWA_FIELD_META: Record<Field, { label: string; placeholder: string }> = {
  facts: {
    label: '现场事实',
    placeholder: '填写已核实的现场客观情况、时间与可见事实…',
  },
  origin: {
    label: '问题来源',
    placeholder: '填写检查任务来源、依据记录号或线索出处…',
  },
  location: {
    label: '位置与区域',
    placeholder: '填写具体车间、楼层、工位或设备区域…',
  },
  division: {
    label: '双方分工',
    placeholder: '填写各方职责边界、牵头方与配合方要求…',
  },
  pending: {
    label: '待核事项',
    placeholder: '记录尚缺证据、未核实前提或存在分歧的问题…',
  },
  next: {
    label: '下一步安排',
    placeholder: '明确复核动作、待补材料及跟进节点…',
  },
  notes: {
    label: '补充备注',
    placeholder: '填写其他需特别提示的边界或说明…',
  },
};

export const SWA_CATEGORIES: Category[] = [
  '企业制度',
  '现场记录',
  '分工材料',
  '其他资料',
];

export const SWA_MAX_QUESTION_LEN = 6000;
export const SWA_UPLOAD_MAX_FILES_PER_BATCH = 12;
export const SWA_UPLOAD_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const SWA_UPLOAD_MAX_BATCH_BYTES = 32 * 1024 * 1024; // 32 MiB
export const SWA_UPLOAD_MAX_TOTAL_ATTACHMENTS = 30;
export const SWA_ALLOWED_UPLOAD_EXTENSIONS = ['.txt', '.docx', '.pdf'] as const;
