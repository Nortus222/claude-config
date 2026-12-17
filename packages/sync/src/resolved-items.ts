import type { DesiredConfig } from '@nortuscc/profile-engine';
import { canonical, contentHash } from '@nortuscc/machine';
import type { ItemValues } from './items.ts';

// Compare profile values before machine choices. Origins do not change an item's value.
export const resolvedItemValues = (desired: DesiredConfig, documents: Readonly<Record<string, string>>): ItemValues => {
  const values = new Map<string, string>();
  for (const file of desired.files) {
    if (file.mode === 'copy') {
      const text = documents[file.src];
      if (!file.managed) values.set(`file:${file.id}`, canonical({ managed: false }));
      else if (text !== undefined) values.set(`file:${file.id}`, contentHash(file, text)!);
    } else {
      for (const [key, { value }] of Object.entries(file.keys ?? {})) values.set(`setting:${file.id}#${key}`, canonical(value));
    }
  }
  for (const skill of desired.skills) values.set(`skill:${skill.source}/${skill.name}`, canonical({
    exact: skill.exact, optional: skill.optional, install: skill.install, pin: skill.pin?.ref ?? null,
  }));
  for (const integration of desired.integrations) {
    const declaration = integration.declaration;
    values.set(`integration:${integration.id}`, canonical({ declaration, enabled: integration.enabled,
      ...(declaration.type === 'hook' && typeof declaration.file === 'string' ? { bytes: documents[declaration.file] ?? null } : {}),
    }));
  }
  return values;
};
