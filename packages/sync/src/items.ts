import { resolvedItemValues } from './resolved-items.ts';
import { desiredOfDocuments, hasProfile, type Documents } from './documents.ts';

export type ItemKind = 'setting' | 'file' | 'skill' | 'integration';

// Logical identities: settings split at the first '#', skills at the final '/'.
export type ItemRef =
  | { readonly kind: 'setting'; readonly fileId: string; readonly key: string }
  | { readonly kind: 'file'; readonly fileId: string }
  | { readonly kind: 'skill'; readonly source: string; readonly name: string }
  | { readonly kind: 'integration'; readonly id: string };

export const parseItemId = (itemId: string): ItemRef | undefined => {
  if (itemId.startsWith('setting:')) {
    const rest = itemId.slice('setting:'.length);
    const at = rest.indexOf('#');
    return at > 0 && at < rest.length - 1 ? { kind: 'setting', fileId: rest.slice(0, at), key: rest.slice(at + 1) } : undefined;
  }
  if (itemId.startsWith('file:')) {
    const fileId = itemId.slice('file:'.length);
    return fileId === '' ? undefined : { kind: 'file', fileId };
  }
  if (itemId.startsWith('skill:')) {
    const rest = itemId.slice('skill:'.length);
    const at = rest.lastIndexOf('/');
    return at > 0 && at < rest.length - 1 ? { kind: 'skill', source: rest.slice(0, at), name: rest.slice(at + 1) } : undefined;
  }
  if (itemId.startsWith('integration:')) {
    const id = itemId.slice('integration:'.length);
    return id === '' ? undefined : { kind: 'integration', id };
  }
  return undefined;
};

// Each item's value in a setup as a comparable string; an absent item has no entry.
export type ItemValues = ReadonlyMap<string, string>;
export type ItemChange = {
  readonly itemId: string;
  readonly kind: ItemKind;
  readonly before: string | undefined;
  readonly after: string | undefined;
};

// Resolve without machine overrides so local choices cannot hide incoming profile changes.
export const itemValues = (documents: Documents, profile?: string): ItemValues =>
  hasProfile(documents, profile) ? resolvedItemValues(desiredOfDocuments(documents, undefined, profile), documents) : new Map();

// Every item whose value differs between two setups, sorted by id, with both values.
export const diffItems = (from: ItemValues, to: ItemValues): ReadonlyArray<ItemChange> =>
  [...new Set([...from.keys(), ...to.keys()])].sort().flatMap((itemId): ItemChange[] => {
    const before = from.get(itemId);
    const after = to.get(itemId);
    const ref = parseItemId(itemId);
    return before === after || ref === undefined ? [] : [{ itemId, kind: ref.kind, before, after }];
  });
