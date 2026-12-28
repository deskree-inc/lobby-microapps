import type { Board, Texts } from "../src/board";
export function board(): Board;
export function texts(): Texts;
export function state(): Record<string, unknown>;
