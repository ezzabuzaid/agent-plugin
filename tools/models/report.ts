export type FormatName =
  | 'gguf'
  | 'ggml'
  | 'safetensors'
  | 'onnx'
  | 'pytorch'
  | 'tflite'
  | 'keras'
  | 'coreml';

/** A file whose head a format sniff matched. */
export interface WeightFile {
  path: string;
  bytes: number;
  format: FormatName;
}

export interface ServedEntry {
  server: string;
  origin: string;
  name: string;
  status: 'loaded' | 'loading' | 'unloaded' | 'sleeping' | 'failed';
}

export interface Model {
  id: string;
  format: FormatName;
  bytes: number;
  files: WeightFile[];
  owner?: string;
  servedBy: ServedEntry[];
}

export type Problem =
  | { kind: 'folder-blocked'; path: string; seconds: number }
  /** The topmost folder that refused a read: the walk never enters it, so nothing under it is reported. */
  | { kind: 'folder-unreadable'; path: string; code: string }
  | { kind: 'entry-without-file'; entry: ServedEntry };

export type Platform = 'darwin' | 'linux';

export interface HostReport {
  host: string;
  platform: Platform;
  models: Model[];
  problems: Problem[];
  walk: { roots: string[]; entries: number; seconds: number };
}
