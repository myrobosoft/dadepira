// The active cell of the Sheets page, so macros can work relative to it (DD.at / ctx.active).
let cur: { sheetId: string; r: number; c: number } | null = null;
export const sheetActive = {
  set(sheetId: string, r: number, c: number): void { cur = { sheetId, r, c }; },
  get(): { sheetId: string; r: number; c: number } | null { return cur; },
};
