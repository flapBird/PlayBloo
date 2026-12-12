// The few Workers runtime types src/worker.ts uses. The full set is generated
// into cloudflare-env.d.ts by `npm run cf:typegen`; that file is gitignored
// and excluded from tsconfig, so the build cannot rely on it being there.

export {};

declare global {
  interface CachePurgeError {
    code: number;
    message: string;
  }

  interface CachePurgeResult {
    success: boolean;
    errors: CachePurgeError[];
  }

  interface ExecutionContext {
    waitUntil(promise: Promise<unknown>): void;
    passThroughOnException(): void;
    /** Workers Cache, scoped to the entrypoint handling this request. */
    cache?: {
      purge(options: { tags?: string[] }): Promise<CachePurgeResult>;
    };
  }
}
