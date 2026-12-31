/* tslint:disable */
/* eslint-disable */

export class WasmInterview {
    free(): void;
    [Symbol.dispose](): void;
    answer(session_id: string, option_id: string, options?: any | null): any;
    askWithOptions(session_id: string, options: any): any;
    ask(session_id: string): any;
    back(session_id: string, target_step_id: string, options?: any | null): any;
    complete(session_id: string, result?: any | null): any;
    create(intent: string, metadata: any): any;
    constructor(steps: any);
    setSuggestion(suggestion: any): void;
}

export class WasmSystemOneClient {
    free(): void;
    [Symbol.dispose](): void;
    capabilities(): Promise<any>;
    decide(state: any, questions: any): Promise<any>;
    constructor(endpoint: string, model: string, token?: string | null, headers?: any | null, timeout_ms?: number | null);
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_wasminterview_free: (a: number, b: number) => void;
    readonly __wbg_wasmsystemoneclient_free: (a: number, b: number) => void;
    readonly wasminterview_answer: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasminterview_ask: (a: number, b: number, c: number) => [number, number, number];
    readonly wasminterview_askWithOptions: (a: number, b: number, c: number, d: any) => [number, number, number];
    readonly wasminterview_back: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasminterview_complete: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly wasminterview_create: (a: number, b: number, c: number, d: any) => [number, number, number];
    readonly wasminterview_new: (a: any) => [number, number, number];
    readonly wasminterview_setSuggestion: (a: number, b: any) => [number, number];
    readonly wasmsystemoneclient_capabilities: (a: number) => any;
    readonly wasmsystemoneclient_decide: (a: number, b: any, c: any) => any;
    readonly wasmsystemoneclient_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
    readonly wasm_bindgen_c99ece729bbb681___convert__closures_____invoke___js_sys_5f67574413d2f0be___Function_fn_wasm_bindgen_c99ece729bbb681___JsValue_____wasm_bindgen_c99ece729bbb681___sys__Undefined___js_sys_5f67574413d2f0be___Function_fn_wasm_bindgen_c99ece729bbb681___JsValue_____wasm_bindgen_c99ece729bbb681___sys__Undefined_______true_: (a: number, b: number, c: any, d: any) => void;
    readonly wasm_bindgen_c99ece729bbb681___convert__closures_____invoke___wasm_bindgen_c99ece729bbb681___JsValue__core_37adf5fa73ae8b92___result__Result_____wasm_bindgen_c99ece729bbb681___JsError___true_: (a: number, b: number, c: any) => [number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_destroy_closure: (a: number, b: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
