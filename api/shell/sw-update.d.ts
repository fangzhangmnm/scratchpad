type SetStatus = (text: string, persist?: boolean) => void;
export declare function installUpdateFlow(els: {
    toast: HTMLElement;
    reload: HTMLElement;
    dismiss: HTMLElement;
    versionLabel: HTMLElement | null;
    setStatus: SetStatus;
}): void;
export declare function forceUpdate(setStatus: SetStatus): Promise<void>;
export {};
