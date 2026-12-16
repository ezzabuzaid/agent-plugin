// Node internals that mutant-hook.mjs patches and that @types/node leaves out.
export {};

declare global {
  namespace NodeJS {
    interface Module {
      _compile(content: string, filename: string, ...rest: unknown[]): unknown;
    }
  }
}

declare module 'node:module' {
  namespace Module {
    const _extensions: Record<
      string,
      (this: unknown, module: Module, filename: string) => void
    >;
  }
}

declare module 'node:diagnostics_channel' {
  // The options object Node's spawn reads after this channel's subscribers return.
  function subscribe(
    name: 'tracing:child_process.spawn:start',
    onMessage: (message: {
      options?: {
        envPairs?: string[];
        file?: string;
        args?: string[];
        cwd?: string;
      };
    }) => void,
  ): void;
}
