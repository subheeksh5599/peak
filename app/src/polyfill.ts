import { Buffer } from "buffer";
// web3.js and anchor expect a global Buffer in the browser.
(globalThis as unknown as { Buffer: typeof Buffer }).Buffer ??= Buffer;
