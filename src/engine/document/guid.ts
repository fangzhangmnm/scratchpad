// GUID：条目（一笔、一个文字块）和张的身份。铸出来就不再变；内存里是 8-4-4-4-12 的十六进制字符串，
// 文件里是 16 个字节。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 3 件）

export function newGuid(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;   // 版本 4
  b[8] = (b[8] & 0x3f) | 0x80;   // RFC 4122 变体
  return guidFromBytes(b, 0);
}

const HEX: string[] = [];
for (let i = 0; i < 256; i++) HEX.push((i + 0x100).toString(16).slice(1));

export function guidFromBytes(b: Uint8Array, at: number): string {
  let s = "";
  for (let i = 0; i < 16; i++) {
    if (i === 4 || i === 6 || i === 8 || i === 10) s += "-";
    s += HEX[b[at + i]];
  }
  return s;
}

// 写进 out[at..at+16)。不是 GUID 的字符串 → 抛错（程序里的毛病，不是文件的毛病）。
export function guidToBytes(guid: string, out: Uint8Array, at: number): void {
  const hex = guid.replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error(`not a GUID: ${guid}`);
  for (let i = 0; i < 16; i++) out[at + i] = parseInt(hex.substr(i * 2, 2), 16);
}
