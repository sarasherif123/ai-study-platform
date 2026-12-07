const axios = require('axios');

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'it', 'its', 'this', 'that', 'these', 'those', 'as', 'can', 'may', 'will',
  'has', 'have', 'had', 'not', 'if', 'then', 'than', 'each', 'all', 'one',
  'only', 'when', 'where', 'which', 'who', 'such', 'into', 'about', 'more',
]);

function tokenizeKeywords(text) {
  const words = String(text || '').toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu) || [];
  return new Set(words.filter((w) => !STOPWORDS.has(w)));
}

function splitIntoSections(text, maxChars = 2400) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return [];
  const paragraphs = cleaned.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const sections = [];
  let current = '';

  for (const para of paragraphs) {
    if (current.length + para.length + 2 <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
    } else {
      if (current) sections.push(current);
      if (para.length <= maxChars) {
        current = para;
      } else {
        // Hard-split oversized paragraph on sentence boundaries instead of truncating
        const sentences = para.split(/(?<=[.!?])\s+/);
        let chunk = '';
        for (const sent of sentences) {
          if (chunk.length + sent.length + 1 <= maxChars) {
            chunk = chunk ? `${chunk} ${sent}` : sent;
          } else {
            if (chunk) sections.push(chunk);
            chunk = sent.slice(0, maxChars);
          }
        }
        current = chunk;
      }
    }
  }
  if (current) sections.push(current);
  return sections;
}

/**
 * AIService.checkGrounding(output) — ensures generated content stays grounded in lecture text.
 */
function checkGrounding(outputText, sourceText, threshold = 0.45) {
  const sourceTokens = tokenizeKeywords(sourceText);
  const outputTokens = tokenizeKeywords(outputText);
  if (!sourceTokens.size || !outputTokens.size) {
    return { grounded: false, score: 0 };
  }
  let overlap = 0;
  for (const token of outputTokens) {
    if (sourceTokens.has(token)) overlap += 1;
  }
  const score = Number((overlap / outputTokens.size).toFixed(2));
  return { grounded: score >= threshold, score };
}

function extractSentences(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sentences = [];
  for (const line of lines) {
    if (/^\d+\.\s+[A-Z][^.:]{2,60}$/.test(line)) continue;
    const cleaned = line.replace(/^[-*•]\s*/, '');
    for (const part of cleaned.split(/(?<=[.!?])\s+/)) {
      const p = part.trim();
      if (p.length >= 25) sentences.push(p);
    }
  }
  return sentences;
}

function extractSectionsWithTopics(text) {
  const blocks = String(text || '').trim().split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const pairs = [];
  let currentTopic = 'Core Concepts';

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const first = lines[0];
    if (/^(?:\d+\.\s*)?[A-Za-z0-9 ,\-/()*]+$/.test(first) && first.length <= 65 && !first.endsWith('.')) {
      currentTopic = first.replace(/^\d+\.\s*/, '').trim();
      const body = lines.slice(1).join('\n').trim();
      if (body) pairs.push({ topic: currentTopic, body });
    } else {
      pairs.push({ topic: currentTopic, body: block });
    }
  }
  return pairs.length ? pairs : [{ topic: 'Core Concepts', body: text }];
}

function extractJsonBlock(raw) {
  if (!raw) return null;
  let cleaned = String(raw).trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    cleaned = fenced[1].trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

async function callLLMJson(systemPrompt, userPrompt) {
  const provider = (process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();

  try {
    if (provider === 'gemini' && geminiKey) {
      const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const resp = await axios.post(
        url,
        {
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
        },
        { params: { key: geminiKey }, timeout: 25000 }
      );
      const raw = resp.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      return extractJsonBlock(raw);
    }

    if (openaiKey) {
      const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
      const resp = await axios.post(
        'https://api.openai.com/v1/chat/completions',
        {
          model,
          temperature: 0.3,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        },
        {
          headers: { Authorization: `Bearer ${openaiKey}` },
          timeout: 25000,
        }
      );
      const raw = resp.data?.choices?.[0]?.message?.content || '';
      return extractJsonBlock(raw);
    }
  } catch (err) {
    console.warn('[Express AIService] LLM API unavailable, using local grounded fallback:', err.message);
  }
  return null;
}

function summarizeLocal(title, text) {
  const sentences = extractSentences(text);
  if (!sentences.length) {
    const snippet = String(text || '').trim().slice(0, 400);
    return { summary: snippet, key_points: snippet ? [snippet] : [] };
  }

  const freq = new Map();
  for (const s of sentences) {
    for (const t of tokenizeKeywords(s)) {
      freq.set(t, (freq.get(t) || 0) + 1);
    }
  }

  const scored = sentences.map((sent, idx) => {
    const tokens = tokenizeKeywords(sent);
    let score = 0;
    for (const t of tokens) score += freq.get(t) || 0;
    score = tokens.size ? score / Math.pow(tokens.size, 0.6) : 0;
    if (sent.includes(':')) score *= 1.15;
    return { score, idx, sent };
  });

  const topOrdered = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(4, scored.length))
    .sort((a, b) => a.idx - b.idx);

  const summary = `${title} covers the core concepts below: ${topOrdered.map((x) => x.sent).join(' ')}`;
  const key_points = [];
  const seen = new Set();

  for (const item of [...scored].sort((a, b) => b.score - a.score)) {
    const key = item.sent.slice(0, 55).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    key_points.push(item.sent.length <= 180 ? item.sent : `${item.sent.slice(0, 177)}...`);
    if (key_points.length >= 6) break;
  }

  return { summary, key_points };
}

async function summarize({ title, text }) {
  const sections = splitIntoSections(text);
  const systemPrompt =
    'You are a Computer Science study assistant. Summarize ONLY using facts in the provided lecture sections. ' +
    'Return JSON: {"summary": string, "key_points": [string, ...]}.';
  const userPrompt = `Lecture Title: ${title}\n\nSections:\n${sections.slice(0, 6).join('\n\n')}`;

  const llm = await callLLMJson(systemPrompt, userPrompt);
  if (llm && typeof llm.summary === 'string' && Array.isArray(llm.key_points)) {
    const grounding = checkGrounding(`${llm.summary} ${llm.key_points.join(' ')}`, text);
    if (grounding.grounded) {
      return {
        summary: llm.summary.trim(),
        key_points: llm.key_points.map((p) => String(p).trim()).filter(Boolean),
        grounded: true,
        grounding_score: grounding.score,
        mode: 'llm',
      };
    }
  }

  const fb = summarizeLocal(title, text);
  const grounding = checkGrounding(`${fb.summary} ${fb.key_points.join(' ')}`, text);
  return {
    ...fb,
    grounded: grounding.grounded,
    grounding_score: grounding.score,
    mode: 'local_fallback',
  };
}

async function explain({ selectedText, contextText = '', simplificationLevel = 1 }) {
  const levelMap = {
    1: 'clear and concise for a university CS student',
    2: 'simpler with plain everyday language',
    3: 'ultra-simple beginner explanation using an everyday analogy',
  };

  const systemPrompt =
    `You are a CS tutor. Explain the selected text in a ${levelMap[simplificationLevel] || levelMap[1]} style ` +
    'with one concrete example. Return JSON: {"explanation": string, "example": string}.';
  const userPrompt = `Selected passage:\n${selectedText}\n\nContext:\n${contextText.slice(0, 3000)}`;

  const llm = await callLLMJson(systemPrompt, userPrompt);
  if (llm && typeof llm.explanation === 'string') {
    return {
      explanation: llm.explanation.trim(),
      example: String(llm.example || '').trim(),
      simplification_level: simplificationLevel,
      mode: 'llm',
    };
  }

  const keywords = [...tokenizeKeywords(selectedText)];
  const keyPhrase = keywords.slice(0, 4).join(', ') || 'this concept';
  const related = extractSentences(contextText).find((s) => keywords.some((k) => s.toLowerCase().includes(k)));

  if (simplificationLevel === 1) {
    return {
      explanation: `In straightforward terms, "${selectedText}" explains how ${keyPhrase} operates in this lecture. ${related || ''}`.trim(),
      example: `Example: Imagine two tasks in a CS system coordinating around ${keywords[0] || 'a shared rule'}—applying this ensures predictable behavior.`,
      simplification_level: 1,
      mode: 'local_fallback',
    };
  }
  if (simplificationLevel === 2) {
    return {
      explanation: `Simpler breakdown: Think of "${selectedText}" as a step-by-step rule for ${keyPhrase}: focus on what triggers it and what outcome it prevents or guarantees.`,
      example: `Simple Example: Picture two students sharing one lab printer—one holds the paper tray while waiting for the cable, illustrating ${keywords[0] || 'coordination'}.`,
      simplification_level: 2,
      mode: 'local_fallback',
    };
  }
  return {
    explanation: `Beginner-friendly version: Without jargon, "${selectedText}" simply means processes or steps either wait in a loop or follow an explicit ordering rule so nothing breaks.`,
    example: `Everyday Analogy: Like two cars meeting on a narrow one-lane bridge—neither can pass until one yields. That captures ${keyPhrase}.`,
    simplification_level: 3,
    mode: 'local_fallback',
  };
}

function seededShuffle(arr, seed) {
  const copy = [...arr];
  let s = (seed || 1) + 42;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function generateQuestions({ title, text, count = 6, includeShort = false, seedOffset = 0 }) {
  const allowed = includeShort ? 'MCQ, TF, and Short' : 'MCQ and TF';
  const systemPrompt =
    `You are a CS professor. Create ${count} grounded questions strictly from the lecture using types ${allowed}. ` +
    'Return JSON: {"questions": [{"text": string, "type": "MCQ"|"TF"|"Short", "options": [string], "correct_answer": string, "explanation": string, "topic": string}]}.';
  const userPrompt = `Title: ${title}\nVariation: ${seedOffset}\n\nContent:\n${text.slice(0, 8000)}`;

  const llm = await callLLMJson(systemPrompt, userPrompt);
  if (llm && Array.isArray(llm.questions) && llm.questions.length > 0) {
    return { questions: llm.questions.slice(0, count), mode: 'llm' };
  }

  const topicBlocks = extractSectionsWithTopics(text);
  const termDefs = [];
  const statements = [];

  for (const { topic, body } of topicBlocks) {
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.replace(/^[-*•]\s*/, '').trim();
      if (line.length < 25) continue;
      const colonMatch = line.match(/^([A-Za-z0-9 \-/()*]{3,45}):\s+(.{20,})$/);
      if (colonMatch) {
        termDefs.push({ topic, term: colonMatch[1].trim(), desc: colonMatch[2].trim() });
      } else {
        for (const sent of line.split(/(?<=[.!?])\s+/)) {
          if (sent.trim().length >= 30 && sent.trim().length <= 220) {
            statements.push({ topic, sent: sent.trim() });
          }
        }
      }
    }
  }

  // Also convert term descriptions into statements if total statements are scarce
  if (statements.length < count && termDefs.length > 0) {
    for (const { topic, term, desc } of termDefs) {
      statements.push({ topic, sent: `${term} means ${desc}` });
    }
  }

  const shuffledDefs = seededShuffle(termDefs, seedOffset + 1);
  const shuffledStmts = seededShuffle(statements, seedOffset + 7);
  const allTerms = termDefs.map((d) => d.term);
  const questions = [];

  for (const { topic, term, desc } of shuffledDefs) {
    if (questions.length >= count) break;
    const distractors = seededShuffle(
      allTerms.filter((t) => t.toLowerCase() !== term.toLowerCase()),
      seedOffset + questions.length
    );
    if (distractors.length >= 3) {
      questions.push({
        text: `Which concept matches this description from ${title}? "${desc}"`,
        type: 'MCQ',
        options: seededShuffle([term, ...distractors.slice(0, 3)], seedOffset + questions.length),
        correct_answer: term,
        explanation: `${term}: ${desc}`,
        topic,
      });
    }
  }

  let tfTrue = true;
  for (const { topic, sent } of shuffledStmts) {
    if (questions.length >= count) break;
    if (includeShort && questions.length === count - 1) {
      questions.push({
        text: `Briefly explain the key rule related to "${topic}" from the course material.`,
        type: 'Short',
        options: [],
        correct_answer: sent,
        explanation: sent,
        topic,
      });
      continue;
    }

    if (tfTrue) {
      questions.push({
        text: `True or False: ${sent}`,
        type: 'TF',
        options: ['True', 'False'],
        correct_answer: 'True',
        explanation: `Directly stated in ${topic}: ${sent}`,
        topic,
      });
    } else {
      const negated = sent.replace(/\b(is|are|can|must|will)\b/, '$1 not');
      const statementText =
        negated !== sent ? negated : `It is false that ${sent.charAt(0).toLowerCase()}${sent.slice(1)}`;
      questions.push({
        text: `True or False: ${statementText}`,
        type: 'TF',
        options: ['True', 'False'],
        correct_answer: 'False',
        explanation: `The material states the opposite: ${sent}`,
        topic,
      });
    }
    tfTrue = !tfTrue;
  }

  // Step 3: Fill any remaining slots with fill-in-the-blank MCQs (mirrors fallback_engine.py)
  let idx = 0;
  const wordPool = Array.from(
    new Set(shuffledStmts.flatMap(({ sent }) => [...tokenizeKeywords(sent)].filter((w) => w.length >= 5)))
  );
  while (questions.length < count && shuffledStmts.length > 0 && idx < shuffledStmts.length * 3) {
    const { topic, sent } = shuffledStmts[idx % shuffledStmts.length];
    idx += 1;
    const words = [...tokenizeKeywords(sent)].filter((w) => w.length >= 5);
    if (words.length === 0) continue;

    const targetWord = words[idx % words.length];
    const escapedWord = targetWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const blanked = sent.replace(new RegExp(`\\b${escapedWord}\\b`, 'i'), '______');
    if (blanked === sent) continue;

    const distractors = seededShuffle(
      wordPool.filter((w) => w !== targetWord),
      seedOffset + questions.length + idx
    );
    while (distractors.length < 3) {
      for (const fallbackWord of ['process', 'resource', 'system', 'algorithm']) {
        if (fallbackWord !== targetWord && !distractors.includes(fallbackWord)) {
          distractors.push(fallbackWord);
        }
      }
    }

    questions.push({
      text: `Complete the statement from ${topic}: "${blanked}"`,
      type: 'MCQ',
      options: seededShuffle([targetWord, ...distractors.slice(0, 3)], seedOffset + questions.length),
      correct_answer: targetWord,
      explanation: sent,
      topic,
    });
  }

  return { questions: questions.slice(0, count), mode: 'local_fallback' };
}

async function gradeShortAnswer({ questionText, correctAnswer, studentAnswer }) {
  const llm = await callLLMJson(
    'Grade a CS short answer against the reference answer. Return JSON: {"is_correct": boolean, "feedback": string}.',
    `Question: ${questionText}\nReference: ${correctAnswer}\nStudent: ${studentAnswer}`
  );
  if (llm && typeof llm.is_correct === 'boolean') {
    return { is_correct: llm.is_correct, feedback: String(llm.feedback || ''), mode: 'llm' };
  }

  const target = tokenizeKeywords(correctAnswer);
  const student = tokenizeKeywords(studentAnswer);
  if (!student.size) {
    return { is_correct: false, feedback: `Empty answer. Expected: ${correctAnswer}`, mode: 'local_fallback' };
  }
  let overlap = 0;
  for (const t of student) if (target.has(t)) overlap += 1;
  const ratio = overlap / Math.max(1, Math.min(target.size, 6));
  const isCorrect = ratio >= 0.35;
  return {
    is_correct: isCorrect,
    feedback: isCorrect
      ? 'Good answer! You captured the core concept.'
      : `Missing key concepts. Reference: ${correctAnswer}`,
    mode: 'local_fallback',
  };
}

/**
 * Grounded Lecture Chat — answers student questions strictly from the lecture text.
 */
async function lectureChat({ title, text, question, history = [] }) {
  const cleanQuestion = String(question || '').trim();
  const sections = splitIntoSections(text, 2000);
  const qTokens = tokenizeKeywords(cleanQuestion);

  const rankedSections = sections
    .map((sec, idx) => {
      const sTokens = tokenizeKeywords(sec);
      let hits = 0;
      for (const t of qTokens) {
        if (sTokens.has(t)) hits += 1;
      }
      return { sec, idx, hits };
    })
    .sort((a, b) => b.hits - a.hits || a.idx - b.idx);

  const topContext = rankedSections
    .slice(0, 4)
    .map((item) => item.sec)
    .join('\n\n');

  const recentHistory = Array.isArray(history)
    ? history.slice(-6).map((m) => `${m.role === 'assistant' ? 'Tutor' : 'Student'}: ${m.content}`).join('\n')
    : '';

  const systemPrompt =
    'You are a grounded Computer Science study tutor. Answer the student question ONLY using facts present in the provided lecture material. ' +
    'If the lecture does not contain enough information to answer, set "out_of_scope": true and state clearly what is missing from this lecture. ' +
    'When explaining algorithms or CS concepts mentioned in the lecture, you may include a short trace or step-by-step illustration consistent with the lecture. ' +
    'Return JSON: {"answer": string, "citations": [string], "out_of_scope": boolean}.';

  const userPrompt =
    `Lecture Title: ${title}\n\n` +
    (recentHistory ? `Recent Conversation:\n${recentHistory}\n\n` : '') +
    `Relevant Lecture Sections:\n${topContext || text.slice(0, 4000)}\n\n` +
    `Student Question: ${cleanQuestion}`;

  const llm = await callLLMJson(systemPrompt, userPrompt);
  if (llm && typeof llm.answer === 'string' && llm.answer.trim()) {
    const answerText = llm.answer.trim();
    const citations = Array.isArray(llm.citations)
      ? llm.citations.map((c) => String(c).trim()).filter(Boolean).slice(0, 3)
      : [];
    const outOfScope = Boolean(llm.out_of_scope);
    const grounding = checkGrounding(`${answerText} ${citations.join(' ')}`, text, 0.25);

    return {
      answer: answerText,
      citations,
      out_of_scope: outOfScope,
      grounded: outOfScope ? true : grounding.grounded,
      grounding_score: outOfScope ? 1 : grounding.score,
      mode: 'llm',
    };
  }

  // Local grounded fallback: match relevant sentences from the lecture
  const sentences = extractSentences(text);
  const scoredSentences = sentences
    .map((sent, idx) => {
      const sTokens = tokenizeKeywords(sent);
      let hits = 0;
      for (const t of qTokens) {
        if (sTokens.has(t)) hits += 1;
        else {
          for (const st of sTokens) {
            if (st.includes(t) || t.includes(st)) {
              hits += 0.5;
              break;
            }
          }
        }
      }
      return { sent, idx, hits };
    })
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.idx - b.idx);

  if (scoredSentences.length === 0) {
    return {
      answer: `I couldn't find a direct answer to "${cleanQuestion}" in "${title}". Try asking about one of the concepts covered in this lecture or highlight a specific paragraph to explain.`,
      citations: [],
      out_of_scope: true,
      grounded: true,
      grounding_score: 1,
      mode: 'local_fallback',
    };
  }

  const topMatches = scoredSentences.slice(0, 3);
  const answer =
    `Based on "${title}", here is what the lecture states:\n\n` +
    topMatches.map((m) => `• ${m.sent}`).join('\n');
  const citations = topMatches.map((m) => (m.sent.length > 160 ? `${m.sent.slice(0, 157)}...` : m.sent));
  const grounding = checkGrounding(answer, text, 0.25);

  return {
    answer,
    citations,
    out_of_scope: false,
    grounded: grounding.grounded,
    grounding_score: grounding.score,
    mode: 'local_fallback',
  };
}

/**
 * Generate focused YouTube search queries and study tips for a student's weak topic.
 */
async function generateVideoSearchPlan({ topic, courseCode = '', courseName = '', contextText = '' }) {
  const cleanTopic = String(topic || 'Computer Science').trim();
  const courseLabel = [courseCode, courseName].filter(Boolean).join(' ').trim();

  const systemPrompt =
    'You are a Computer Science academic advisor. A student missed quiz/exam questions on a weak topic. ' +
    'Produce 3 concise, high-signal YouTube search queries to find clear educational CS tutorials (do NOT invent video URLs or IDs) ' +
    'and 2 short actionable study tips. ' +
    'Return JSON: {"suggested_queries": [string], "study_tips": [string]}.';

  const userPrompt =
    `Weak Topic: ${cleanTopic}\n` +
    (courseLabel ? `Course: ${courseLabel}\n` : '') +
    (contextText ? `Related Lecture Context:\n${contextText.slice(0, 1200)}\n` : '');

  const llm = await callLLMJson(systemPrompt, userPrompt);
  if (llm && Array.isArray(llm.suggested_queries) && llm.suggested_queries.length > 0) {
    return {
      suggestedQueries: llm.suggested_queries.map((q) => String(q).trim()).filter(Boolean).slice(0, 3),
      studyTips: Array.isArray(llm.study_tips)
        ? llm.study_tips.map((t) => String(t).trim()).filter(Boolean).slice(0, 3)
        : [],
      mode: 'llm',
    };
  }

  const baseCourse = courseName || courseCode || 'Computer Science';
  const contextKeywords = [...tokenizeKeywords(contextText)].slice(0, 3).join(' ');
  const suggestedQueries = [
    `${cleanTopic} ${baseCourse} tutorial explained`,
    `${cleanTopic} examples and practice problems computer science`,
    contextKeywords ? `${cleanTopic} ${contextKeywords} lecture` : `${cleanTopic} crash course`,
  ];

  const studyTips = [
    `Re-read the lecture section covering "${cleanTopic}" and trace one worked example step-by-step.`,
    `After watching a tutorial on "${cleanTopic}", retake a quiz to verify the weak point is resolved.`,
  ];

  return { suggestedQueries, studyTips, mode: 'local_fallback' };
}

module.exports = {
  checkGrounding,
  summarize,
  explain,
  generateQuestions,
  gradeShortAnswer,
  lectureChat,
  generateVideoSearchPlan,
};
