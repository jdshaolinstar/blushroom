// Runware: upload, multi-reference room edit (Seedream 5.5), before->after reveal video (Seedance 2.5 Flash).
import { logEvent } from './activity';
import { fetchRetry } from './net';

const KEY = process.env.EXPO_PUBLIC_RUNWARE_API_KEY || '';
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

async function run(label: string, tasks: any[], opts: { timeoutMs?: number; retries?: number; fresh?: boolean } = {}) {
  const t0 = Date.now();
  let ok = false;
  let cost: number | undefined;
  try {
    // fresh: new taskUUID on every attempt so a retry never collides with a half-finished task
    const r = await fetchRetry(
      'https://api.runware.ai/v1',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
        body: opts.fresh === false ? JSON.stringify(tasks) : () => JSON.stringify(tasks.map((t) => ({ ...t, taskUUID: uuid() }))),
      },
      { timeoutMs: opts.timeoutMs ?? 40000, retries: opts.retries ?? 2 },
    );
    const j = await r.json();
    if (!r.ok || j.errors?.length) throw new Error(`Runware: ${JSON.stringify(j.errors || j).slice(0, 300)}`);
    ok = true;
    cost = (j.data || []).reduce((s: number, d: any) => s + (d.cost || 0), 0) || undefined;
    return j.data as any[];
  } finally {
    logEvent({ sponsor: 'Runware', endpoint: tasks[0]?.taskType, label, ms: Date.now() - t0, ok, cost });
  }
}

/** Upload a base64 JPEG and get a public URL usable as a reference everywhere. */
export async function uploadImage(base64: string): Promise<string> {
  const media = base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
  const data = await run('upload photo', [{ taskType: 'mediaStorage', taskUUID: uuid(), operation: 'upload', media }]);
  return data[0].mediaURL;
}

export type RenderItem = { image: string; name: string };

export function buildPrompt(items: RenderItem[], vibe: string, notes?: string) {
  const list = items.map((it, i) => `image ${i + 2}: ${it.name}`).join('; ');
  return (
    `Image 1 is a real photo of the user's room. Redesign this exact room in a "${vibe}" style with a soft pink (#FFBAFF) color palette. ` +
    (items.length
      ? `Physically add these exact products into the room as new furniture and decor, each looking exactly like its reference image (same shape, material and color), realistically scaled with natural shadows. Do not just recolor existing objects; the products must be clearly visible: ${list}. `
      : 'Add pink furniture and decor that fit the space. ') +
    (notes?.trim() ? `The owner's wishes: ${notes.trim()}. ` : '') +
    `Keep the room's architecture, walls, windows, doors, floor, camera angle, perspective and lighting identical to image 1. ` +
    `Photorealistic interior design photo, high detail.`
  );
}

/** Edit the user's room with up to 9 product references. */
export async function renderRoom(roomUrl: string, items: RenderItem[], vibe: string, notes?: string): Promise<string> {
  const refs = [roomUrl, ...items.slice(0, 9).map((i) => i.image)];
  const positivePrompt = buildPrompt(items.slice(0, 9), vibe, notes);
  const base = { taskType: 'imageInference', outputType: 'URL', outputFormat: 'JPG', numberResults: 1, includeCost: true, positivePrompt, inputs: { referenceImages: refs } };
  try {
    const d = await run('Seedream 5.5 · redesign room', [{ ...base, taskUUID: uuid(), model: 'bytedance:seedream@5.5', resolution: '2K' }], { timeoutMs: 90000, retries: 1 });
    return d[0].imageURL;
  } catch (e) {
    // fallback: Nano Banana 2
    const d = await run('Nano Banana 2 · redesign room (fallback)', [{ ...base, taskUUID: uuid(), model: 'google:4@3', resolution: '1K' }], { timeoutMs: 90000, retries: 1 });
    return d[0].imageURL;
  }
}

/** Start the before -> after reveal video. Returns a task id to poll. */
export async function startReveal(beforeUrl: string, afterUrl: string): Promise<string> {
  const taskUUID = uuid();
  await run('Seedance 2.5 Flash · reveal video', [
    {
      taskType: 'videoInference',
      taskUUID,
      model: 'bytedance:seedance@2.5-flash',
      positivePrompt:
        'Smooth cinematic camera glide through the room as it magically transforms into the pink redesign. Furniture and decor appear gracefully, soft warm light, interior design reveal, no people, no text.',
      inputs: {
        frameImages: [
          { image: beforeUrl, frame: 'first' },
          { image: afterUrl, frame: 'last' },
        ],
      },
      resolution: '720p',
      duration: 5,
      outputFormat: 'MP4',
      deliveryMethod: 'async',
      includeCost: true,
    },
  ], { fresh: false, retries: 0, timeoutMs: 30000 });
  return taskUUID;
}

/** Poll until the video is ready. */
export async function waitForVideo(taskUUID: string, onProgress?: (p: number) => void): Promise<string> {
  const started = Date.now();
  await new Promise((r) => setTimeout(r, 8000));
  while (Date.now() - started < 5 * 60 * 1000) {
    let j: any;
    try {
      const r = await fetchRetry(
        'https://api.runware.ai/v1',
        { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY }, body: JSON.stringify([{ taskType: 'getResponse', taskUUID }]) },
        { timeoutMs: 15000, retries: 1 },
      );
      j = await r.json();
    } catch {
      await new Promise((r) => setTimeout(r, 4000)); // connection blip: keep polling
      continue;
    }
    if (j.errors?.length) throw new Error(`Runware video: ${JSON.stringify(j.errors).slice(0, 300)}`);
    const row = (j.data || []).find((d: any) => d.taskUUID === taskUUID) || j.data?.[0];
    if (row?.status === 'success' && row.videoURL) {
      logEvent({ sponsor: 'Runware', endpoint: 'videoInference', label: 'reveal video ready', ms: Date.now() - started, ok: true, cost: row.cost });
      return row.videoURL;
    }
    if (row?.status === 'error') throw new Error('Video failed');
    if (row?.progress != null) onProgress?.(row.progress);
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error('Video timed out');
}
