/// <reference types="node" />
export type CheckRegistrar = (name: string, fn: () => void | Promise<void>) => void;
