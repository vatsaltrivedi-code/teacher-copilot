export const config = {
  runtime: 'edge'
};

const DEFAULT_MODEL = 'gemini-3.1-flash-lite';

function jsonError(message, status) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, x-access-code'
      }
    });
  }

  if (req.method !== 'POST') {
    return jsonError('Method not allowed', 405);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonError('Server is missing GEMINI_API_KEY environment variable.', 500);
  }

  const requiredCode = process.env.TEACHER_ACCESS_CODE;
  if (requiredCode) {
    const providedCode = req.headers.get('x-access-code') || '';
    if (providedCode.trim() !== requiredCode.trim()) {
      return jsonError('Invalid invite code. Please check with your admin.', 401);
    }
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return jsonError('Invalid JSON body.', 400);
  }

  const model = body.model || DEFAULT_MODEL;
  const level = body.level || 'High School';
  const subject = body.subject || 'General';
  const style = body.style || 'Everyday analogies';
  const lessonTopic = body.lessonTopic || subject || 'General class';

  const systemPrompt = `You are a real-time, invisible teaching copilot helping a live online teacher.
Profile:
- Student level: ${level}
- Subject/course: ${subject}
- Current topic: ${lessonTopic}
- Preferred explanation style: ${style}

Respond FAST in under 65 words total, formatted EXACTLY with these 3 headings so the teacher can scan in 0.5 seconds while speaking:

**Say this:** (1 natural, warm sentence answering directly at the ${level} level using a "${style}" approach—no robotic textbook tone)
**Example:** (1 short, vivid everyday analogy or 1-line formula)
**Bridge back:** (1 short sentence connecting this back to "${lessonTopic}", especially if the question was off-topic or a weird curveball)`;

  const parts = [];
  if (body.questionText) {
    parts.push({ text: `Student question / context: ${body.questionText}` });
  } else {
    parts.push({
      text: 'Listen to the attached student audio clip and answer their question using the screen context if helpful. If the audio is only silence, background noise, or a brief filler like "okay", reply briefly asking the teacher to continue.'
    });
  }

  if (body.audioBase64) {
    parts.push({
      inlineData: {
        mimeType: body.audioMimeType || 'audio/webm',
        data: body.audioBase64
      }
    });
  }

  if (body.screenBase64) {
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: body.screenBase64
      }
    });
  }

  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

  const upstream = await fetch(geminiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 220
      }
    })
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    return jsonError(`Gemini API error (${upstream.status}): ${errText.slice(0, 200)}`, upstream.status);
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*'
    }
  });
}
