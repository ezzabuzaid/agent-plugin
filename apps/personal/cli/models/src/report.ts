import {
  type Model,
  type Platform,
  type Problem,
  type Served,
  inventory,
} from '@zukhruf/model-discovery';
import { z } from 'zod';

/** What the probe prints: the inventory of one host. */
export const hostReport = z.object({
  host: z.string(),
  platform: z.enum(['darwin', 'linux']) satisfies z.ZodType<Platform>,
  ...inventory.shape,
});

export type HostReport = z.infer<typeof hostReport>;

/** What the caller prints for every host it asked: the probe's types, each tagged with the host's label. */
export interface FleetReport {
  hosts: { host: string; platform: Platform }[];
  models: (Model & { host: string })[];
  unattached: (Served & { host: string })[];
  problems: HostProblem[];
}

export type HostProblem =
  | (Problem & { host: string })
  /** The host gave no report: it could not be reached, its probe failed or timed out, it printed no JSON, or its report has a wrong shape. */
  | { kind: 'host-unreachable'; host: string; error: string };
