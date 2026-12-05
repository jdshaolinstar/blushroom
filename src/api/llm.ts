// TrustedRouter (OpenAI-compatible, private routing): vision + reasoning.
import { logEvent } from './activity';

const KEY = process.env.EXPO_PUBLIC_TRUSTEDROUTER_API_KEY || '';
const MODELS = ['google/gemini-3.8-flash', 'openai/gpt-5-mini'];

async function chatJSON(label: string, content: any[]): Promise<any> {
  let lastErr: any;
  for (const model of MODELS) {
    const t0 = Date.now();
    let ok = false;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 9000);
    try {
      const r = await fetch('https://api.trustedrouter.com/v1/chat/completions', {
        signal: ac.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content }],
          response_format: { type: 'json_object' },
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(`TrustedRouter ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
      const text: string = j.choices?.[0]?.message?.content || '{}';
      ok = true;
      return JSON.parse(text.replace(/^```(json)?|```$/g, '').trim());
    } catch (e: any) {
      lastErr = e;
      if (e?.name === 'AbortError' || /Network request failed/i.test(e?.message || '')) break; // unreachable: don't wait on a second model
    } finally {
      clearTimeout(timer);
      logEvent({ sponsor: 'TrustedRouter', endpoint: '/chat/completions', label: `${label} · ${model}`, ms: Date.now() - t0, ok });
    }
  }
  throw lastErr;
}

export type RoomInfo = {
  room_type: string;
  style: string;
  summary: string;
  ideas: string[]; // product categories that would transform it
};

export async function analyzeRoom(imageUrl: string): Promise<RoomInfo> {
  const j = await chatJSON('vision · analyze room', [
    {
      type: 'text',
      text:
        'You are an interior stylist. Look at this room photo. Return JSON: ' +
        '{"room_type":"bedroom|living room|...","style":"2-4 words describing current style","summary":"one sentence describing the room, layout and free spaces","ideas":["4 furniture/decor categories that would most transform it, e.g. accent chair, area rug, floor lamp, wall art"]}',
    },
    { type: 'image_url', image_url: { url: imageUrl } },
  ]);
  return {
    room_type: j.room_type || 'room',
    style: j.style || 'simple',
    summary: j.summary || 'a room',
    ideas: Array.isArray(j.ideas) && j.ideas.length ? j.ideas.slice(0, 4) : ['accent chair', 'area rug', 'floor lamp', 'wall art'],
  };
}

export async function identifyItem(imageUrl: string): Promise<{ name: string; category: string; search_query: string }> {
  const j = await chatJSON('vision · identify item', [
    {
      type: 'text',
      text: 'Identify the main furniture or home decor product in this photo. Return JSON: {"name":"short product name with color and material","category":"e.g. armchair","search_query":"a shopping search query to find this exact kind of product"}',
    },
    { type: 'image_url', image_url: { url: imageUrl } },
  ]);
  return { name: j.name || 'Item', category: j.category || 'decor', search_query: j.search_query || j.name || 'pink decor' };
}
