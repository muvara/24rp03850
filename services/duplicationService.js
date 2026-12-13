const natural = require('natural');
const { removeStopwords } = require('stopword');
const db = require('../config/db');

const tokenizer = new natural.WordTokenizer();
const stemmer = natural.PorterStemmer;

const SYNONYM_MAP = {
  hydration: 'water',
  hydrate: 'water',
  watering: 'water',
  irrigate: 'irrigation',
  irrigating: 'irrigation',
  humidity: 'moisture',
  message: 'sms',
  messaging: 'sms',
  notification: 'alert',
  notify: 'alert',
  warning: 'alert',
  cellphone: 'phone',
  smartphone: 'phone',
  mobile: 'phone',
  crops: 'crop',
  plants: 'crop',
  plant: 'crop',
  vegetation: 'crop',
  automated: 'automatic',
  automate: 'automatic',
  smart: 'automatic',
  microcontroller: 'arduino',
  esp32: 'arduino',
  esp8266: 'arduino',
  solar: 'photovoltaic',
  pv: 'photovoltaic',
};

/**
 * Tokenizes, normalizes synonyms, removes stopwords, and applies Porter stemming.
 */
function normalizeAndStem(rawText) {
  if (!rawText) return [];
  const rawTokens = tokenizer.tokenize(String(rawText).toLowerCase());
  const mappedTokens = rawTokens.map((t) => SYNONYM_MAP[t] || t);
  const filtered = removeStopwords(mappedTokens).filter((t) => t.length > 1);
  return filtered.map((t) => stemmer.stem(t));
}

function buildProjectText(proj) {
  return [
    proj.ProjectName || '',
    proj.ProjectProblems || '',
    proj.ProjectSolutions || '',
    proj.ProjectAbstract || '',
  ].join(' ');
}

/**
 * Computes TF-IDF vectors for an array of token arrays using natural.TfIdf-compatible weighting.
 */
function computeTfIdfVectors(docTokensList) {
  const docCount = docTokensList.length;
  const df = new Map();

  for (const tokens of docTokensList) {
    for (const term of new Set(tokens)) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }

  return docTokensList.map((tokens) => {
    const tf = new Map();
    for (const term of tokens) {
      tf.set(term, (tf.get(term) || 0) + 1);
    }
    const vec = new Map();
    const len = tokens.length || 1;
    for (const [term, count] of tf.entries()) {
      const idf = 1 + Math.log((docCount + 1) / ((df.get(term) || 0) + 1));
      vec.set(term, (count / len) * idf);
    }
    return vec;
  });
}

function cosineSimilarity(vecA, vecB) {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [term, valA] of vecA.entries()) {
    normA += valA * valA;
    if (vecB.has(term)) {
      dot += valA * vecB.get(term);
    }
  }
  for (const valB of vecB.values()) {
    normB += valB * valB;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Evaluates a proposal against an explicit list of candidate projects (pure, testable).
 */
function scoreProposalAgainstCandidates(proposal, candidates) {
  if (!candidates || candidates.length === 0) {
    return {
      similarityPercentage: 0,
      status: 'ORIGINAL',
      flagColor: 'Green',
      matchedProject: null,
    };
  }

  const proposalTokens = normalizeAndStem(buildProjectText(proposal));
  const candidateTokenLists = candidates.map((c) => normalizeAndStem(buildProjectText(c)));
  const vectors = computeTfIdfVectors([proposalTokens, ...candidateTokenLists]);

  const proposalVec = vectors[0];
  let highestScore = 0;
  let closestProject = null;

  for (let i = 0; i < candidates.length; i++) {
    const score = cosineSimilarity(proposalVec, vectors[i + 1]);
    if (score > highestScore) {
      highestScore = score;
      closestProject = candidates[i];
    }
  }

  const similarityPercentage = Number((highestScore * 100).toFixed(2));
  let status = 'ORIGINAL';
  let flagColor = 'Green';

  if (similarityPercentage >= 70) {
    status = 'BLOCKED_CLONE';
    flagColor = 'Red';
  } else if (similarityPercentage >= 35) {
    status = 'FLAGGED_REVIEW';
    flagColor = 'Yellow';
  }

  return {
    similarityPercentage,
    status,
    flagColor,
    matchedProject: closestProject
      ? {
          code: closestProject.ProjectCode,
          name: closestProject.ProjectName,
          status: closestProject.ProjectStatus || 'Unknown',
        }
      : null,
  };
}

/**
 * Fetches candidate projects via MySQL FULLTEXT (+ recent fallback) and scores similarity.
 */
async function checkProposalDuplication(proposal, excludeProjectCode = null) {
  const combinedQueryText = buildProjectText(proposal);
  const searchTerms = normalizeAndStem(combinedQueryText).slice(0, 20).join(' ');

  let candidates = [];
  if (searchTerms) {
    const [ftRows] = await db.query(
      `SELECT ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, ProjectStatus
       FROM Project
       WHERE (? IS NULL OR ProjectCode <> ?)
         AND MATCH(ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract) AGAINST(? IN NATURAL LANGUAGE MODE)
       LIMIT 30`,
      [excludeProjectCode, excludeProjectCode, searchTerms]
    );
    candidates = ftRows;
  }

  if (candidates.length < 15) {
    const existingCodes = new Set(candidates.map((c) => c.ProjectCode));
    const [fallbackRows] = await db.query(
      `SELECT ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, ProjectStatus
       FROM Project
       WHERE (? IS NULL OR ProjectCode <> ?)
       ORDER BY SubmittedAt DESC
       LIMIT 50`,
      [excludeProjectCode, excludeProjectCode]
    );
    for (const row of fallbackRows) {
      if (!existingCodes.has(row.ProjectCode)) {
        candidates.push(row);
      }
    }
  }

  return scoreProposalAgainstCandidates(proposal, candidates);
}

module.exports = {
  checkProposalDuplication,
  scoreProposalAgainstCandidates,
  normalizeAndStem,
  cosineSimilarity,
};
