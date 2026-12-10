export declare function loadDeck(): Promise<Uint8Array | null>;
export declare function saveDeck(bytes: Uint8Array): Promise<void>;
export declare function deleteDeck(): Promise<void>;
export declare function getMeta(key: string): Promise<any>;
export declare function setMeta(key: string, value: unknown): Promise<void>;
export interface Debounced<A extends unknown[]> {
    (...args: A): void;
    flush(): void;
    cancel(): void;
}
export declare function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): Debounced<A>;
