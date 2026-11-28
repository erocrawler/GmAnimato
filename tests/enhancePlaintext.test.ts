import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  env: {
    CUSTOM_VL_URL: 'http://vl.test/v1/chat/completions',
    CUSTOM_VL_AUTH_MODE: 'bearer',
    CUSTOM_VL_API_KEY: 'test-key',
    CUSTOM_VL_MODEL: 'test-model',
    CUSTOM_VL_REQUEST_TEMPLATE: 'strata', // real template: no response_format
    CUSTOM_VL_ERROR_LOG: '/tmp/enhance-plaintext-test-errors.log',
  } as Record<string, string | undefined>,
}));
vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('sharp', () => ({ default: () => ({}) }));

import {
  enhanceMiniMaxPrompt,
  isUsableEnhancedPrompt,
  normalizeEnhancedPromptText,
} from '../src/lib/imageRecognition';

const I2V_BODY =
  'integrated_multimodal_description:\n[Shot 1] A woman with long black hair stands by a window, soft morning light on her face; the camera slowly pushes in.\n' +
  '[Shot 2] At 00:03.000, she turns and says: <d>[Chinese] 早上好。</d> A sign reads "OPEN".\n\n' +
  'overall_soundscape:\nQuiet room tone with distant birds.\n\n' +
  'non_diegetic_music:\nN/A';
const REF2V_BODY =
  'subject_definitions:\n<Picture 1> 作为 <Subject 1> 人物外观来源。\n\nsummary:\n[reference generation] ...\n\nretention_analysis:\n<Subject 1> (appears in [Shot 1]): fully_preserved - hair.\n\n' +
  'detailed_description:\nThe target video is cinematic. [Shot 1] <Subject 1> walks forward; the camera tracks back at slow speed, soft light and a shallow depth of field fill the frame.\n\n' +
  'overall_soundscape:\nFootsteps.\n\nnon_diegetic_music:\nN/A';

describe('normalizeEnhancedPromptText', () => {
  it('keeps clean plain text unchanged', () => {
    expect(normalizeEnhancedPromptText(I2V_BODY)).toBe(I2V_BODY);
    expect(isUsableEnhancedPrompt(I2V_BODY, 'i2v')).toBe(true);
    expect(isUsableEnhancedPrompt(REF2V_BODY, 'ref2v')).toBe(true);
  });

  it('keeps braces inside plain text (no outermost-{} chopping)', () => {
    const t = I2V_BODY.replace('A sign reads', 'A {glowing} sign reads');
    expect(normalizeEnhancedPromptText(t)).toContain('{glowing}');
    expect(normalizeEnhancedPromptText(t)).toContain('non_diegetic_music:');
  });

  it('strips code fences (with and without language, with preface)', () => {
    expect(normalizeEnhancedPromptText('```\n' + I2V_BODY + '\n```')).toBe(I2V_BODY);
    expect(normalizeEnhancedPromptText('```text\n' + I2V_BODY + '\n```\n')).toBe(I2V_BODY);
    expect(normalizeEnhancedPromptText('Here is the result:\n```\n' + I2V_BODY + '\n```')).toBe(I2V_BODY);
    expect(normalizeEnhancedPromptText('```\n' + I2V_BODY)).toBe(I2V_BODY); // unclosed
  });

  it('drops a short chatty preface and Markdown-styled headings', () => {
    const md = I2V_BODY.replace('integrated_multimodal_description:', '**integrated_multimodal_description:**')
      .replace('overall_soundscape:', '## overall_soundscape');
    const out = normalizeEnhancedPromptText('Sure! Here is the enhanced prompt:\n\n' + md);
    expect(out).toBe(I2V_BODY);
  });

  it('unwraps a valid JSON envelope (string)', () => {
    const json = JSON.stringify({ enhanced_prompt: I2V_BODY }, null, 2);
    expect(normalizeEnhancedPromptText(json)).toBe(I2V_BODY);
    expect(normalizeEnhancedPromptText('```json\n' + json + '\n```')).toBe(I2V_BODY);
    expect(normalizeEnhancedPromptText('Here you go:\n' + json)).toBe(I2V_BODY);
  });

  it('rebuilds layout from an object-shaped enhanced_prompt (the old TypeError case)', () => {
    const json = JSON.stringify({
      enhanced_prompt: {
        integrated_multimodal_description: '[Shot 1] A cat on a roof, wide shot, golden light, camera static.',
        overall_soundscape: ['Wind.', 'Distant traffic.'],
        non_diegetic_music: 'N/A',
      },
    });
    const out = normalizeEnhancedPromptText(json);
    expect(out).toBe(
      'integrated_multimodal_description:\n[Shot 1] A cat on a roof, wide shot, golden light, camera static.\n\n' +
        'overall_soundscape:\nWind.\nDistant traffic.\n\nnon_diegetic_music:\nN/A'
    );
    expect(() => normalizeEnhancedPromptText(JSON.stringify({ enhanced_prompt: [1, 'x', { a: 'b' }] }))).not.toThrow();
    expect(normalizeEnhancedPromptText(JSON.stringify({ enhanced_prompt: null }))).toBe('');
  });

  it('handles a bare section object without the wrapper', () => {
    const json = JSON.stringify({ integrated_multimodal_description: '[Shot 1] x '.repeat(10), overall_soundscape: 'Hum.' });
    const out = normalizeEnhancedPromptText(json);
    expect(out.startsWith('integrated_multimodal_description:\n[Shot 1]')).toBe(true);
    expect(out).toContain('\n\noverall_soundscape:\nHum.');
  });

  it('loose-extracts an unclosed string ("...text}")', () => {
    const raw = '{\n  "enhanced_prompt": "integrated_multimodal_description:\\n[Shot 1] A man runs.\\n\\noverall_soundscape:\\nSteps.\\n\\nnon_diegetic_music:\\nN/A}';
    const out = normalizeEnhancedPromptText(raw);
    expect(out).toContain('integrated_multimodal_description:\n[Shot 1] A man runs.');
    expect(out).toContain('non_diegetic_music:\nN/A');
    expect(out).not.toContain('\\n');
    expect(out).not.toContain('enhanced_prompt');
  });

  it('loose-extracts unescaped inner quotes', () => {
    const raw = '{"enhanced_prompt": "integrated_multimodal_description:\n[Shot 1] A sign reads "OPEN" in red. She says <d>[English] "Hi".</d>\n\noverall_soundscape:\nHum.\n\nnon_diegetic_music:\nN/A"}';
    const out = normalizeEnhancedPromptText(raw);
    expect(out).toContain('A sign reads "OPEN" in red.');
    expect(out.endsWith('N/A')).toBe(true);
    expect(out.startsWith('integrated_multimodal_description:')).toBe(true);
  });

  it('loose-extracts escaped content with \\" and \\n when JSON is otherwise broken', () => {
    const raw = '{"enhanced_prompt": "integrated_multimodal_description:\\n[Shot 1] She says \\"hi\\" and leaves.\\n\\noverall_soundscape:\\nHum. [oops';
    const out = normalizeEnhancedPromptText(raw);
    expect(out).toContain('She says "hi" and leaves.');
    expect(out).toContain('\n\noverall_soundscape:\nHum.');
  });

  it('repairs sections written as JSON keys', () => {
    const raw = '{"enhanced_prompt": "integrated_multimodal_description:\\n[Shot 1] Walk.",\n\n"overall_soundscape":\nSteps.",\n\n"non_diegetic_music":\nN/A"}';
    const out = normalizeEnhancedPromptText(raw);
    expect(out).toContain('overall_soundscape:');
    expect(out).toContain('non_diegetic_music:');
    expect(out).not.toContain('"non_diegetic_music"');
  });

  it('handles a truncated envelope (length cut, no closing at all)', () => {
    const raw = '{"enhanced_prompt": "integrated_multimodal_description:\\n[Shot 1] A long walk vented devised conceived vented devised';
    const out = normalizeEnhancedPromptText(raw);
    expect(out.startsWith('integrated_multimodal_description:\n[Shot 1] A long walk')).toBe(true);
    expect(out).not.toContain('enhanced_prompt');
  });

  it('strips thinking content mixed in (closed, unclosed opener ignored, orphan closer)', () => {
    expect(normalizeEnhancedPromptText('<think>plan {x} ...</think>\n' + I2V_BODY)).toBe(I2V_BODY);
    expect(normalizeEnhancedPromptText('reasoning here...\n</think>\n\n' + I2V_BODY)).toBe(I2V_BODY);
    expect(normalizeEnhancedPromptText('<think>a</think><think>b</think>' + JSON.stringify({ enhanced_prompt: I2V_BODY }))).toBe(I2V_BODY);
  });

  it('returns "" for empty / non-string input and never throws', () => {
    for (const v of ['', '   \n', null, undefined, 42, {}, [], '<think>only thoughts</think>', '```\n```']) {
      expect(() => normalizeEnhancedPromptText(v as any)).not.toThrow();
      expect(normalizeEnhancedPromptText(v as any)).toBe('');
    }
  });

  it('isUsable rejects short / headingless / leaked-envelope text', () => {
    expect(isUsableEnhancedPrompt('', 'i2v')).toBe(false);
    expect(isUsableEnhancedPrompt('I cannot help with that.', 'i2v')).toBe(false);
    expect(isUsableEnhancedPrompt('x'.repeat(500), 'i2v')).toBe(false);
    expect(isUsableEnhancedPrompt(I2V_BODY, 'ref2v')).toBe(false);
    expect(isUsableEnhancedPrompt('{"enhanced_prompt": "' + I2V_BODY, 'i2v')).toBe(false);
  });
});

// ---- end-to-end through enhanceMiniMaxPrompt with a mocked backend ---------------
const reply = (content: unknown) =>
  ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }), text: async () => '' }) as any;
const fail = (status: number, body = '') =>
  ({ ok: false, status, json: async () => ({}), text: async () => body }) as any;

describe('enhanceMiniMaxPrompt (plain text, mocked backend)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  const run = (workflowType: 'i2v' | 'ref2v' = 'i2v', locale = 'zh', prompt = '女孩在窗边') =>
    enhanceMiniMaxPrompt({ prompt, workflowType, locale, durationSeconds: 5 });

  it('returns plain text and sends a plain-text system prompt with the language rule', async () => {
    fetchMock.mockResolvedValueOnce(reply(I2V_BODY));
    expect(await run('i2v', 'zh')).toBe(I2V_BODY);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    const sys: string = body.messages[0].content;
    expect(sys).toContain('LANGUAGE (highest priority)');
    expect(sys).toContain('用中文输出');
    expect(sys).toContain('中文');
    expect(sys).not.toContain('Output ONLY {"enhanced_prompt"');
    expect(sys).toContain('OUTPUT FORMAT');
    expect(body.response_format).toBeUndefined();
  });

  it('en locale default language is English; ref2v prompt also gets the rules', async () => {
    fetchMock.mockResolvedValueOnce(reply(REF2V_BODY));
    await run('ref2v', 'en');
    const sys: string = JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content;
    expect(sys).toContain('the OUTPUT LANGUAGE is English by default');
    expect(sys).not.toMatch(/in 中文|in English,/);
    expect(sys).toContain('starting directly with the heading line "subject_definitions:"');
    expect(sys).not.toContain('Output ONLY {"enhanced_prompt"');
  });

  it('still returns usable text when the model emits the old JSON envelope (valid / object / broken)', async () => {
    fetchMock.mockResolvedValueOnce(reply(JSON.stringify({ enhanced_prompt: I2V_BODY })));
    expect(await run()).toBe(I2V_BODY);
    fetchMock.mockResolvedValueOnce(reply(JSON.stringify({ enhanced_prompt: { integrated_multimodal_description: '[Shot 1] ' + 'walk '.repeat(30), overall_soundscape: 'x', non_diegetic_music: 'N/A' } })));
    const obj = await run();
    expect(typeof obj).toBe('string');
    expect(obj).toContain('integrated_multimodal_description:\n[Shot 1]');
    fetchMock.mockResolvedValueOnce(reply('{"enhanced_prompt": "' + I2V_BODY.replace(/\n/g, '\\n') ));
    expect(await run()).toBe(I2V_BODY);
    expect(fetchMock).toHaveBeenCalledTimes(3); // no retries needed
  });

  it('resamples on empty / unusable output, at most 3 attempts total', async () => {
    fetchMock
      .mockResolvedValueOnce(reply(''))
      .mockResolvedValueOnce(reply('Sorry, no.'))
      .mockResolvedValueOnce(reply(I2V_BODY));
    expect(await run()).toBe(I2V_BODY);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('gives null (not a throw) when every attempt is empty/useless', async () => {
    fetchMock.mockResolvedValue(reply('no'));
    expect(await run()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('returns best long headingless text after exhausting attempts', async () => {
    const long = 'A long free-form description. '.repeat(20);
    fetchMock.mockResolvedValue(reply(long));
    expect((await run())?.startsWith('A long free-form')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry timeouts / 504 / 524 and surfaces the error', async () => {
    fetchMock.mockResolvedValueOnce(fail(504, 'gateway timeout'));
    await expect(run()).rejects.toThrow(/504/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(fail(524, '<html>timeout</html>'));
    await expect(run()).rejects.toThrow(/524/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockClear();
    const abort = Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
    fetchMock.mockRejectedValueOnce(abort);
    await expect(run()).rejects.toThrow(/aborted/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries a transient 502 and then succeeds', async () => {
    fetchMock.mockResolvedValueOnce(fail(502, 'structured_output_failed')).mockResolvedValueOnce(reply(I2V_BODY));
    expect(await run()).toBe(I2V_BODY);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('array-style content and thinking blocks are handled', async () => {
    fetchMock.mockResolvedValueOnce(reply([{ type: 'text', text: '<think>hmm</think>' }, { type: 'text', text: I2V_BODY }]));
    expect(await run()).toBe(I2V_BODY);
  });

  it('never calls .trim on a non-string: object enhanced_prompt returns text', async () => {
    fetchMock.mockResolvedValueOnce(reply('{"enhanced_prompt":{"integrated_multimodal_description":"[Shot 1] ' + 'walk slowly. '.repeat(10) + '","overall_soundscape":"x","non_diegetic_music":"N/A"}}'));
    const out = await run();
    expect(typeof out).toBe('string');
    expect(out).not.toMatch(/enhanced_prompt/);
  });
});
