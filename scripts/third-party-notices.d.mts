export function runtimePackages(lock: { packages?: Record<string, { version?: string; license?: string; dev?: boolean; optional?: boolean; devOptional?: boolean }> }): { name: string; dir: string; version?: string; license: string }[];
export function thirdPartyNotices(root: string): string;
