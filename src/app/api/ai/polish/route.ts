import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

const ALLOWED_LANGUAGES = new Set(['same', 'hinglish', 'hindi', 'english']);
const ALLOWED_TONES = new Set(['natural', 'warm', 'polite', 'shorter']);
const MAX_DRAFT_CHARS = 1500;
const GEMINI_TIMEOUT_MS = 18_000;

function getLanguageInstruction(language: string): string {
  switch (language) {
    case 'hinglish':
      return 'Write the output strictly in Hinglish using natural Roman/Latin script only (no Devanagari).';
    case 'hindi':
      return 'Write the output strictly in natural Hindi using Devanagari script only.';
    case 'english':
      return 'Write the output strictly in clear natural English.';
    default:
      return 'Keep the exact same language and script style as the input draft.';
  }
}

function getToneInstruction(tone: string): string {
  switch (tone) {
    case 'warm':
      return 'Use a warm, affectionate, gentle tone without adding fake promises or over-the-top fluff.';
    case 'polite':
      return 'Use a polite, respectful, considerate tone.';
    case 'shorter':
      return 'Make it concise and shorter while preserving every factual detail, constraint, and feeling.';
    default:
      return 'Use a natural, conversational, human messaging tone.';
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const userRl = checkRateLimit(`ai_polish_user:${user.id}`, 12, 60_000);
  if (!userRl.allowed) {
    return NextResponse.json(
      { error: `Too many polish requests. Try again in ${userRl.retryAfterSec}s.` },
      {
        status: 429,
        headers: { ...NO_STORE, 'Retry-After': String(userRl.retryAfterSec) },
      }
    );
  }

  const ipRl = checkRateLimit(`ai_polish_ip:${getClientIp(request)}`, 30, 60_000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please wait before trying again.' },
      {
        status: 429,
        headers: { ...NO_STORE, 'Retry-After': String(ipRl.retryAfterSec) },
      }
    );
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: 'AI Draft Assistant is unavailable because GEMINI_API_KEY is not configured on the server.',
        code: 'AI_NOT_CONFIGURED',
      },
      { status: 503, headers: NO_STORE }
    );
  }

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400, headers: NO_STORE });
  }

  // Send and accept ONLY draft, language, and tone
  const draft = typeof body?.draft === 'string' ? body.draft.trim() : '';
  const language = typeof body?.language === 'string' ? body.language.trim().toLowerCase() : 'same';
  const tone = typeof body?.tone === 'string' ? body.tone.trim().toLowerCase() : 'natural';

  if (!draft) {
    return NextResponse.json({ error: 'Please enter a draft message first.' }, { status: 400, headers: NO_STORE });
  }
  if (draft.length > MAX_DRAFT_CHARS) {
    return NextResponse.json(
      { error: `Draft exceeds the ${MAX_DRAFT_CHARS} character limit.` },
      { status: 400, headers: NO_STORE }
    );
  }
  if (!ALLOWED_LANGUAGES.has(language) || !ALLOWED_TONES.has(tone)) {
    return NextResponse.json({ error: 'Invalid language or tone option.' }, { status: 400, headers: NO_STORE });
  }

  const configuredModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const candidateModels =
    configuredModel === 'gemini-flash-latest'
      ? [configuredModel]
      : [configuredModel, 'gemini-flash-latest'];
  const systemPrompt = [
    'You rewrite a user’s private chat draft into ONE polished message suggestion.',
    getLanguageInstruction(language),
    getToneInstruction(tone),
    'STRICT FIDELITY RULES:',
    '- Preserve exact meaning, all names, dates, times, numbers, uncertainty ("maybe", "shayad", "not sure"), and explicit commitments/refusals.',
    '- NEVER invent new promises, apologies not implied, future call times, or facts not present in the draft.',
    '- For example, "aaj call nahi kar paunga busy hu" can become "Aaj thoda busy hoon, isliye call nahi kar paunga." and MUST NOT add promises like calling tomorrow.',
    '- Return JSON strictly matching {"suggestion":"..."} with a single polished string and no explanations.',
  ].join('\n');

  const deadlineSignal = AbortSignal.timeout(GEMINI_TIMEOUT_MS);

  try {
    let providerRes: Response | null = null;
    for (const model of candidateModels) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent`;
      providerRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: deadlineSignal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [
            {
              role: 'user',
              parts: [{ text: draft }],
            },
          ],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 420,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (providerRes.status !== 404) break;
    }

    if (!providerRes || !providerRes.ok) {
      const status = providerRes?.status === 429 ? 429 : 502;
      return NextResponse.json(
        {
          error:
            status === 429
              ? 'AI provider rate limit reached. Please try again shortly.'
              : 'AI provider could not polish your message right now.',
          code: 'AI_PROVIDER_ERROR',
        },
        { status, headers: NO_STORE }
      );
    }

    const payload = await providerRes.json();
    const rawText: string =
      payload?.candidates?.[0]?.content?.parts
        ?.map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim() || '';

    if (!rawText) {
      return NextResponse.json(
        { error: 'AI provider returned an empty suggestion. Try again.', code: 'AI_EMPTY_RESPONSE' },
        { status: 502, headers: NO_STORE }
      );
    }

    let suggestion = rawText;
    try {
      const parsed = JSON.parse(rawText);
      if (typeof parsed?.suggestion === 'string' && parsed.suggestion.trim()) {
        suggestion = parsed.suggestion.trim();
      }
    } catch {
      suggestion = rawText.replace(/^["']|["']$/g, '').trim();
    }

    if (!suggestion) {
      return NextResponse.json(
        { error: 'Could not extract a clean suggestion.', code: 'AI_PARSE_ERROR' },
        { status: 502, headers: NO_STORE }
      );
    }

    return NextResponse.json(
      { suggestion: suggestion.slice(0, MAX_DRAFT_CHARS + 200) },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    // Deliberately never log user drafts or suggestions
    return NextResponse.json(
      {
        error: isTimeout
          ? 'AI request timed out. Your original draft is unchanged.'
          : 'Unable to reach AI assistant right now.',
        code: isTimeout ? 'AI_TIMEOUT' : 'AI_NETWORK_ERROR',
      },
      { status: isTimeout ? 504 : 502, headers: NO_STORE }
    );
  }
}
