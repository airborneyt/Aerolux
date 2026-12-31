// src/lib/aerolux/impressions/presentation.svelte.js
import { navigate, router } from '../../../stores/router.svelte.js';
import { getImpressionsMonthSummary, getLatestImpressionsMonth, getAutomaticImpressionsMonth, markImpressionsPresented } from './index.js';
import { demoSummary, monthBounds, monthOf } from './monthly.js';

export const impressionsPresentation = $state({ summary: null, returnPage: 'home', returnPath: null, returnIntent: null });

export function presentImpressions(summary) {
  if (!summary) return false;
  if (router.page !== 'impressions') {
    impressionsPresentation.returnPage = router.page;
    impressionsPresentation.returnPath = router.subPath;
    impressionsPresentation.returnIntent = router.intent;
  }
  impressionsPresentation.summary = summary;
  navigate('impressions');
  return true;
}
export function closeImpressions() {
  const { returnPage, returnIntent, returnPath } = impressionsPresentation;
  impressionsPresentation.summary = null;
  navigate(returnPage, returnIntent, returnPath);
}
export async function openLatestImpressions() {
  return presentImpressions(await getLatestImpressionsMonth());
}
export async function maybePresentImpressions() {
  const summary = await getAutomaticImpressionsMonth();
  if (!summary || router.page !== 'home') return false;
  const opened = presentImpressions(summary);
  if (opened) await markImpressionsPresented(summary.key);
  return opened;
}
export async function openDeveloperImpressions(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      Object.keys(options).some(k => !['year','month','demo'].includes(k)) ||
      ('demo' in options && typeof options.demo !== 'boolean') ||
      (('year' in options) !== ('month' in options))) throw new TypeError('Expected { year, month, demo }');
  const now = monthOf(new Date());
  if ('year' in options) monthBounds(options.year, options.month);
  if (options.demo) {
    const { year, month } = 'year' in options ? options : now;
    return presentImpressions(demoSummary(year, month));
  }
  if ('year' in options) return presentImpressions(await getImpressionsMonthSummary(options.year, options.month));
  const latest = await getLatestImpressionsMonth();
  if (latest) return presentImpressions(latest);
  const current = await getImpressionsMonthSummary(now.year, now.month);
  return current.meaningful ? presentImpressions(current) : false;
}
