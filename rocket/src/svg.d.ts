declare module '*.svg' { const text: string; export default text; }
declare const DEV: boolean;   // Set by build.mjs; true with ROCKET_DEV=1, which builds in the readout and tuning panel.
