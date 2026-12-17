import type {
  Inventory,
  Model,
  Platform,
  Problem,
  Served,
} from '@zukhruf/model-discovery';

/** What the probe prints: the inventory of one host. */
export interface HostReport extends Inventory {
  readonly host: string;
  readonly platform: Platform;
}

/** What the caller prints for every host it asked: the probe's types, each tagged with the host's label. */
export interface FleetReport {
  hosts: { host: string; platform: Platform }[];
  models: (Model & { host: string })[];
  unattached: (Served & { host: string })[];
  problems: HostProblem[];
}

export type HostProblem =
  | (Problem & { host: string })
  /** The host gave no report: it could not be reached, its probe failed or timed out, or it printed no JSON. */
  | { kind: 'host-unreachable'; host: string; error: string };
