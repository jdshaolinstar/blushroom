// Live log of every sponsor API call, shown in the "Powered by" panel.
import { useEffect, useState } from 'react';

export type Sponsor = 'Context.dev' | 'Runware' | 'TrustedRouter';

export type ApiEvent = {
  id: number;
  sponsor: Sponsor;
  endpoint: string;
  label: string;
  ms: number;
  ok: boolean;
  credits?: number;
  remaining?: number;
  cost?: number;
  at: number;
};

let events: ApiEvent[] = [];
let nextId = 1;
const listeners = new Set<(e: ApiEvent[]) => void>();

export function logEvent(e: Omit<ApiEvent, 'id' | 'at'>) {
  events = [{ ...e, id: nextId++, at: Date.now() }, ...events].slice(0, 200);
  listeners.forEach((l) => l(events));
}

export function useActivity() {
  const [list, setList] = useState(events);
  useEffect(() => {
    listeners.add(setList);
    return () => {
      listeners.delete(setList);
    };
  }, []);
  return list;
}

export function totals(list: ApiEvent[]) {
  const ctx = list.filter((e) => e.sponsor === 'Context.dev');
  return {
    ctxCalls: ctx.length,
    ctxCredits: ctx.reduce((s, e) => s + (e.credits || 0), 0),
    ctxRemaining: ctx.find((e) => e.remaining != null)?.remaining,
    ctxEndpoints: new Set(ctx.map((e) => e.endpoint)).size,
    runwareCost: list.filter((e) => e.sponsor === 'Runware').reduce((s, e) => s + (e.cost || 0), 0),
    llmCalls: list.filter((e) => e.sponsor === 'TrustedRouter').length,
  };
}
