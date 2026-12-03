// Shared pure helpers for the /admin dashboard components.

export const SET_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/i;

export function loraLabel(id: string, loraPresets: any[] = []): string {
  return loraPresets.find((p: any) => p.id === id)?.label || id;
}

/** Flattened, de-duplicated LoRA ids of a set (nested `set:` members expanded, cycle-safe). */
export function expandLoraSet(
  name: string,
  loraSets: Record<string, string[]>,
  seen: string[] = [],
): string[] {
  if (seen.includes(name)) return [];
  const out: string[] = [];
  for (const m of loraSets[name] || []) {
    const ids = m.startsWith('set:')
      ? expandLoraSet(m.slice(4), loraSets, [...seen, name])
      : [m];
    for (const id of ids) if (!out.includes(id)) out.push(id);
  }
  return out;
}

const RES_NAME: Record<string, string> = {
  '480p': '480p',
  '720p': 'ESRGAN 2x',
  '720p-hd': '720p native',
  '768p': '768p',
};

export function describeRule(r: any): string {
  const parts: string[] = [];
  if (typeof r.additive === 'number' && r.additive !== 0) {
    parts.push(`${r.additive > 0 ? '+' : ''}${r.additive}`);
  }
  if (typeof r.multiplier === 'number') parts.push(`×${r.multiplier}`);
  const w = r.when || {};
  const cond: string[] = [];
  if (w.exactResolution) cond.push(RES_NAME[w.exactResolution] || w.exactResolution);
  if (typeof w.minDuration === 'number') cond.push(`≥${w.minDuration}s`);
  if (w.hasRefVideo === true) cond.push('with ref video');
  if (w.hasRefVideo === false) cond.push('without ref video');
  if (Array.isArray(w.usingLoras) && w.usingLoras.length) {
    cond.push(`using ${w.usingLoras.length} LoRA(s)`);
  }
  return parts.join(' ') + (cond.length ? ` when ${cond.join(', ')}` : '');
}

export function describeRuleSet(name: string, quotaRuleSets: Record<string, any[]>): string {
  const rules = quotaRuleSets[name] || [];
  return rules.length ? rules.map(describeRule).join('; ') : '(empty)';
}

export function sanitizeLoraPresets(presets: any[]) {
  if (!Array.isArray(presets)) return [];
  return presets
    .filter((p: any) => p && p.id)
    .map((p: any) => ({
      id: p.id,
      label: p.label || p.id,
      nodeId: p.nodeId || '61:dyn1',
      default: Number(p.default ?? 1),
      min: p.min !== undefined ? Number(p.min) : 0,
      max: p.max !== undefined ? Number(p.max) : 1.5,
      step: p.step !== undefined ? Number(p.step) : 0.05,
      chain: p.chain === 'low' ? 'low' : 'high',
      isConfigurable: typeof p.isConfigurable === 'boolean' ? p.isConfigurable : true,
      enabled: typeof p.enabled === 'boolean' ? p.enabled : true,
      defaultEnabled:
        typeof p.defaultEnabled === 'boolean'
          ? p.defaultEnabled
          : typeof p.enabled === 'boolean'
            ? p.enabled
            : true,
      tags: Array.isArray(p.tags) ? p.tags.map((t: any) => String(t).toLowerCase()) : [],
      presetGroup: typeof p.presetGroup === 'string' ? p.presetGroup : 'Custom',
      autoAddToWorkflows: typeof p.autoAddToWorkflows === 'boolean' ? p.autoAddToWorkflows : false,
    }));
}

/** Drop empty/NaN numbers and empty conditions so the saved JSON is minimal. */
export function cleanRuleSets(quotaRuleSetsSnapshot: Record<string, any[]>): Record<string, any[]> {
  const out: Record<string, any[]> = {};
  for (const [name, rules] of Object.entries(quotaRuleSetsSnapshot)) {
    out[name] = rules.map((r: any) => {
      const w = r.when || {};
      const when: any = {};
      if (typeof w.minDuration === 'number') when.minDuration = w.minDuration;
      if (w.exactResolution) when.exactResolution = w.exactResolution;
      if (typeof w.hasRefVideo === 'boolean') when.hasRefVideo = w.hasRefVideo;
      if (Array.isArray(w.usingLoras) && w.usingLoras.length) when.usingLoras = w.usingLoras;
      const rule: any = {
        id: String(r.id || '').trim() || `rule-${Math.random().toString(36).slice(2, 7)}`,
        when,
      };
      if (r.label) rule.label = r.label;
      if (typeof r.multiplier === 'number' && Number.isFinite(r.multiplier)) rule.multiplier = r.multiplier;
      if (typeof r.additive === 'number' && Number.isFinite(r.additive) && r.additive !== 0) {
        rule.additive = r.additive;
      }
      return rule;
    });
  }
  return out;
}
