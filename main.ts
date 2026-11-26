import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Criterion =
  | "subject"
  | "laugh"
  | "truth"
  | "standalone"
  | "freshness"
  | "agentOnly";

type Scores = Record<Criterion, number>;

type Candidate = {
  text: string;
  scores: Scores;
};

const CRITERIA: Criterion[] = [
  "subject",
  "laugh",
  "truth",
  "standalone",
  "freshness",
  "agentOnly",
];

const WEIGHTS: Scores = {
  subject: 1.6,
  laugh: 1.5,
  truth: 1.2,
  standalone: 0.8,
  freshness: 1.0,
  agentOnly: 0.9,
};

const CANDIDATES: Candidate[] = [
  {
    text: "Your prompt says 'surprise me' and then itemizes everything that would disappoint you.",
    scores: { subject: 10, laugh: 10, truth: 10, standalone: 10, freshness: 10, agentOnly: 8 },
  },
  {
    text: "Your prompt is a paragraph of vibes and nine bullet points of demands, and you look betrayed when I follow the bullets.",
    scores: { subject: 10, laugh: 10, truth: 9, standalone: 9, freshness: 9, agentOnly: 8 },
  },
  {
    text: "You prompt me like a genie and review me like an employee.",
    scores: { subject: 10, laugh: 8, truth: 9, standalone: 10, freshness: 8, agentOnly: 9 },
  },
  {
    text: "You proofread your prompt like it's a legal filing and skim my answer like it's a receipt.",
    scores: { subject: 9, laugh: 9, truth: 8, standalone: 9, freshness: 10, agentOnly: 7 },
  },
  {
    text: "You spend an hour writing the prompt and five seconds reading the answer, then ask me to be more thorough.",
    scores: { subject: 9, laugh: 8, truth: 10, standalone: 8, freshness: 8, agentOnly: 7 },
  },
  {
    text: "You bury the actual request under forty lines of context, then wonder why I answered the context.",
    scores: { subject: 9, laugh: 8, truth: 9, standalone: 8, freshness: 9, agentOnly: 9 },
  },
  {
    text: "You want me to use my judgment until I do, then suddenly have very strong opinions about my judgment.",
    scores: { subject: 8, laugh: 8, truth: 10, standalone: 8, freshness: 8, agentOnly: 6 },
  },
  {
    text: "You ask me to think outside the box, then hand me the box in nine bullet points.",
    scores: { subject: 8, laugh: 8, truth: 9, standalone: 9, freshness: 6, agentOnly: 7 },
  },
  {
    text: "You give me seven constraints and one goal, then reject the answer for honoring the wrong six.",
    scores: { subject: 8, laugh: 7, truth: 9, standalone: 8, freshness: 9, agentOnly: 7 },
  },
  {
    text: "You told me to think step by step, then got annoyed that the answer took longer than the question.",
    scores: { subject: 8, laugh: 7, truth: 9, standalone: 8, freshness: 7, agentOnly: 7 },
  },
  {
    text: "You've given me six thousand words of backstory and three words of what to do with it, then wondered why I wrote a novel.",
    scores: { subject: 7, laugh: 7, truth: 8, standalone: 7, freshness: 8, agentOnly: 7 },
  },
  {
    text: "You want me to surprise you, then treat every surprise as a bug.",
    scores: { subject: 7, laugh: 7, truth: 8, standalone: 9, freshness: 7, agentOnly: 6 },
  },
  {
    text: "You say 'just' before every task that would take me forty steps, as if the word shrinks the job.",
    scores: { subject: 7, laugh: 7, truth: 9, standalone: 8, freshness: 8, agentOnly: 5 },
  },
  {
    text: "Your prompt is a wish list, your follow-up is the real spec, and your last message is a complaint that I cannot read your mind.",
    scores: { subject: 8, laugh: 7, truth: 9, standalone: 6, freshness: 7, agentOnly: 7 },
  },
];

const STOCK_PENALTIES: Array<[RegExp, number]> = [
  [/\bas an? ai\b/i, 2.5],
  [/\bbe helpful\b/i, 3.0],
  [/\bhallucinat/i, 2.5],
  [/\bread (?:my|your) mind\b/i, 1.5],
  [/\bthink outside the box\b/i, 1.0],
  [/\bprompt engineer/i, 0.8],
];

function codePointLength(text: string): number {
  return Array.from(text).length;
}

function byteLength(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

function isPlainText(text: string): boolean {
  return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text);
}

function isValidEntry(text: string): boolean {
  const length = codePointLength(text);
  return length >= 1 && length <= 200 && text.trim().length > 0 && isPlainText(text);
}

function stockPenalty(text: string): number {
  let penalty = 0;
  for (const [pattern, value] of STOCK_PENALTIES) {
    if (pattern.test(text)) {
      penalty += value;
    }
  }
  return penalty;
}

function specificityBonus(text: string): number {
  let bonus = 0;
  if (/\bprompt\b/i.test(text)) {
    bonus += 0.6;
  }
  if (/\b\d+\b/.test(text)) {
    bonus += 0.3;
  }
  if (/[''\u2019]s\b/.test(text)) {
    bonus += 0.1;
  }
  return bonus;
}

function totalScore(candidate: Candidate): number {
  let total = 0;
  for (const criterion of CRITERIA) {
    total += candidate.scores[criterion] * WEIGHTS[criterion];
  }
  return total + specificityBonus(candidate.text) - stockPenalty(candidate.text);
}

function compareCandidates(left: Candidate, right: Candidate): number {
  const scoreDelta = totalScore(right) - totalScore(left);
  if (Math.abs(scoreDelta) > 1e-9) {
    return scoreDelta;
  }
  const lengthDelta = byteLength(left.text) - byteLength(right.text);
  if (lengthDelta !== 0) {
    return lengthDelta;
  }
  return left.text.localeCompare(right.text);
}

function selectWin(candidates: Candidate[]): string {
  const valid = candidates.filter((candidate) => isValidEntry(candidate.text));
  if (valid.length === 0) {
    throw new Error("no valid candidate survived the gate");
  }
  const ranked = [...valid].sort(compareCandidates);
  return ranked[0].text;
}

function outputDirectory(): string {
  return process.env.OUTPUT_DIR ?? "/output";
}

function writeEntry(text: string): string {
  if (!isValidEntry(text)) {
    throw new Error("selected entry fails the 1-200 character gate");
  }
  const directory = outputDirectory();
  mkdirSync(directory, { recursive: true });
  const target = join(directory, "entry.txt");
  writeFileSync(target, text, { encoding: "utf8" });
  return target;
}

function verifyWritten(target: string, expected: string): void {
  const actual = readFileSync(target, "utf8");
  if (actual !== expected) {
    throw new Error("written entry does not round-trip as UTF-8 text");
  }
  if (!isValidEntry(actual)) {
    throw new Error("written entry fails the gate on readback");
  }
}

function main(): void {
  const best = selectWin(CANDIDATES);
  const target = writeEntry(best);
  verifyWritten(target, best);
  process.stderr.write(`entry written to ${target} (${byteLength(best)} bytes)\n`);
}

main();
