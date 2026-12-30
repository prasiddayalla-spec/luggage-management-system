import { GoogleGenAI } from '@google/genai';

export interface FaceVerificationResult {
  matched: boolean;
  confidence: number;
  livenessPassed: boolean;
  spoofRisk: 'low' | 'medium' | 'high';
  faceDetectedInRegistered: boolean;
  faceDetectedInLive: boolean;
  reason: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Biometric verification service is not configured (GEMINI_API_KEY missing). Luggage release is blocked until verification service is available.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function verifyFaceWithLiveness(params: {
  registeredBuffer: Buffer;
  registeredMime: string;
  liveBuffer: Buffer;
  liveMime: string;
}): Promise<FaceVerificationResult> {
  const ai = getGeminiClient();

  const prompt =
    'Compare Image 1 (registered visitor) vs Image 2 (live frame). Verify: (1) human face visible in both; (2) same individual by stable facial geometry (be strict); (3) Image 2 is a live person (no screen bezel, glare, moire, flat printed photo, paper edge, or replay cues). Return JSON only.';

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    generation_config: { thinking_level: 'minimal' },
    system_instruction:
      'Strict biometric & anti-spoof verifier. Set matched=false if uncertain. Set livenessPassed=false if photo/screen spoof cues exist. Keep reason under 18 words.',
    input: [
      {
        type: 'image',
        mime_type: params.registeredMime,
        data: params.registeredBuffer.toString('base64'),
      },
      {
        type: 'image',
        mime_type: params.liveMime,
        data: params.liveBuffer.toString('base64'),
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          faceDetectedInRegistered: { type: 'boolean' },
          faceDetectedInLive: { type: 'boolean' },
          matched: { type: 'boolean' },
          confidence: { type: 'number' },
          livenessPassed: { type: 'boolean' },
          spoofRisk: { type: 'string', enum: ['low', 'medium', 'high'] },
          reason: { type: 'string' },
        },
        required: [
          'faceDetectedInRegistered',
          'faceDetectedInLive',
          'matched',
          'confidence',
          'livenessPassed',
          'spoofRisk',
          'reason',
        ],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Verification service returned an empty analysis. Luggage release remains blocked.');
  }

  let parsed: FaceVerificationResult;
  try {
    parsed = JSON.parse(rawText) as FaceVerificationResult;
  } catch {
    throw new Error('Verification service returned an unreadable response. Please retry.');
  }

  const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0));
  const passedIdentity = Boolean(
    parsed.faceDetectedInRegistered &&
      parsed.faceDetectedInLive &&
      parsed.matched &&
      confidence >= 0.72
  );
  const passedLiveness = Boolean(parsed.livenessPassed && parsed.spoofRisk !== 'high');

  return {
    matched: passedIdentity,
    confidence,
    livenessPassed: passedLiveness,
    spoofRisk: parsed.spoofRisk === 'high' || parsed.spoofRisk === 'medium' ? parsed.spoofRisk : 'low',
    faceDetectedInRegistered: Boolean(parsed.faceDetectedInRegistered),
    faceDetectedInLive: Boolean(parsed.faceDetectedInLive),
    reason: String(parsed.reason || (passedIdentity && passedLiveness ? 'Identity and liveness verified.' : 'Identity or liveness check failed.')).slice(0, 300),
  };
}
