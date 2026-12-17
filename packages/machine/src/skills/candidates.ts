import { isSkillAdditionName } from '@nortuscc/profile-engine';

// Native sanitizeName, constrained to Task1's canonical declaration subset after transformation.
export const nativeInstalledName = (name: string) => name.toLowerCase().replace(/[^a-z0-9._]+/g, '-')
  .replace(/^[.\-]+|[.\-]+$/g, '').substring(0, 255) || 'unnamed-skill';

// Safe, bounded native --skill operand whose installed name the declaration layer supports.
export const isSkillCandidateSelector = (name: string): boolean => name.length > 0 && name.length <= 255
  && name === name.trim() && !['.', '..', '*'].includes(name) && !name.startsWith('-')
  && !/[/\\\x00-\x1f\x7f-\x9f]/.test(name) && isSkillAdditionName(nativeInstalledName(name));
