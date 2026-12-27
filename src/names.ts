// Plugin and maker names as LUNA gives them.
import type { Plugin } from './engine/types';
import { matchKey } from './engine/words';

/** LUNA names UA's UAD-2 plugins' maker "universal_audio_inc". */
export const vendorName = (name: string): string => (/^universal[ _]audio/i.test(name) ? 'Universal Audio' : name);

/** "FabFilter Pro-Q 4" by FabFilter -> "Pro-Q 4"; "Wavesfactory" isn't cut by "Waves". */
export function stripVendor(name: string, vendor: string): string {
  let rest = matchKey(vendor);
  if (!rest || !matchKey(name).startsWith(rest) || matchKey(name) === rest) return name;
  let at = 0;
  for (; rest && at < name.length; at++) rest = rest.slice(matchKey(name[at]!).length);
  if (/^[\p{L}\p{N}]/u.test(name.slice(at))) return name;
  return name.slice(at).replace(/^[\s\-–:_]+/, '') || name;
}

/** UA sells many plugins twice: "UAD ..." runs on its hardware. */
export const platformOf = (name: string, vendor: string): Plugin['platform'] =>
  vendor !== 'Universal Audio' ? undefined : /^UAD /.test(name) ? 'uad' : 'uadx';
