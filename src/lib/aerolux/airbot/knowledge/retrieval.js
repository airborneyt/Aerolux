// src/lib/aerolux/airbot/knowledge/retrival.js
// local lexical retrieval over the generated documentation corpus
import indexDocument from './index-document.js';

const CORPUS_KEY = Symbol.for('aerolux.loadedCorpus');
let loadedArtifact = globalThis[CORPUS_KEY] ?? null;
let corpusPromise = null;

export function loadCorpus() {
    if (loadedCorpus()) return Promise.resolve(loadedCorpus());
    corpusPromise ??= import('./corpus.js').then(m => {
        loadedArtifact = m.default;
        globalThis[CORPUS_KEY] = loadedArtifact;
        return loadedArtifact;
    }).catch(error => {
        corpusPromise = null;
        throw error;
    });
    return corpusPromise;
}

export function loadedCorpus() {
    return loadedArtifact ??= globalThis[CORPUS_KEY] ?? null;
}

export function setLoadedCorpus(artifact) {
    loadedArtifact = artifact;
    globalThis[CORPUS_KEY] = artifact;
    corpusPromise = artifact ? Promise.resolve(artifact) : null;
}

export const DEFAULT_LIMIT = 4;
export const MIN_CONFIDENCE_COVERAGE = 0.6;
export const MAX_PASSAGE_CHARS = 1500;

const STOPWORDS = new Set([
    'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'before', 'but', 'by', 'can', 'could',
    'did', 'do', 'does', 'for', 'from', 'get', 'had', 'has', 'have', 'how', 'i', 'if', 'in',
    'into', 'is', 'it', 'its', 'me', 'my', 'node', 'nodes', 'of', 'on', 'or', 'our', 'should',
    'so', 'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this',
    'to', 'too', 'use', 'using', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'who',
    'why', 'will', 'with', 'would', 'you', 'your', 'aerolux', 'support', 'supports', 'supported',
    'available', 'have', 'has', 'able', 'there', 'about', 'difference', 'between',
    'work', 'works', 'working', 'happen', 'happens', 'mean', 'means',
    'set', 'up', 'explain', 'tell', 'need', 'needs', 'please', 'know', 'make', 'makes', 'using', 'via',
]);

const SYNONYMS = {
    colour: 'color', colourful: 'color', colouring: 'color',
    behaviour: 'behavior', behaviours: 'behavior',
    posterise: 'posterize', posterised: 'posterize',
    quantise: 'quantize', quantised: 'quantize',
    normalise: 'normalize', centre: 'center', grey: 'gray',
    configure: 'config', configured: 'config', configuration: 'config', configurations: 'config',
    setup: 'config', setting: 'config', settings: 'config',
    launchpad: 'launchpad', novation: 'launchpad',
};

const BRITISH_PAIRS = [
    ['colour', 'color'], ['behaviour', 'behavior'], ['posterise', 'posterize'],
    ['quantise', 'quantize'], ['normalise', 'normalize'], ['centre', 'center'],
    ['grey', 'gray'], ['visualise', 'visualize'], ['customise', 'customize'],
    ['organise', 'organize'], ['recognise', 'recognize'],
];

const GENERIC_NODE_WORDS = new Set([
    'which', 'what', 'the', 'this', 'that', 'these', 'those', 'all', 'any', 'some', 'every',
    'simulation', 'simulations', 'colour', 'color', 'colors', 'colours', 'generator', 'generators',
    'shape', 'shapes', 'transform', 'transforms', 'temporal', 'utility', 'modifier', 'modifiers',
    'airbot', 'kinetic', 'velocity', 'stage', 'output', 'outputs', 'input', 'inputs', 'internal',
    'stateful', 'stateless', 'special', 'available', 'supported', 'built', 'other', 'different',
    'kind', 'type', 'types', 'new', 'custom', 'composite', 'group', 'main', 'graph',
]);

const VERSION_QUERY_RE = /\b(?:which|what)\s+version\b|\b(?:docs?|documentation|app|aerolux)\s+version\b|\bversion\s+(?:of\s+)?(?:this\s+)?(?:docs?|documentation|aerolux|app)\b|\b(?:aerolux|app)\s+\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b|\bversion\s+\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b/i;

export function normalizeText(value) {
    let text = String(value ?? '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '');
    for (const [british, american] of BRITISH_PAIRS) {
        text = text.replace(new RegExp(`\\b${british}\\b`, 'g'), american);
        text = text.replace(new RegExp(`\\b${american}\\b`, 'g'), american);
    }
    return text;
}

function stem(token) {
    if (SYNONYMS[token]) return SYNONYMS[token];
    let t = token;
    if (t.endsWith("'s")) t = t.slice(0, -2);
    if (t.length > 4 && t.endsWith('ies')) return `${t.slice(0, -3)}y`;
    if (t.length > 4 && t.endsWith('ing')) t = t.slice(0, -3);
    else if (t.length > 4 && t.endsWith('ed')) t = t.slice(0, -2);
    if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) t = t.slice(0, -1);
    return SYNONYMS[t] ?? t;
}

export function tokenize(value, { keepStopwords = false } = {}) {
    const split = String(value ?? '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
    const out = [];
    for (const raw of normalizeText(split).split(/[^a-z0-9]+/)) {
        if (!raw) continue;
        const token = stem(raw);
        if (!token) continue;
        if (!keepStopwords && STOPWORDS.has(token)) continue;
        if (/^\d+$/.test(token)) continue;
        out.push(token);
    }
    return out;
}

function phraseOf(value) {
    return normalizeText(value)
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');
}

function countTokens(tokens) {
    const counts = new Map();
    for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
    return counts;
}

function normalizeAlias(value) {
    return phraseOf(value);
}

let cachedArtifact = null;
let cachedIndex = null;

function buildIndex(artifact) {
    const docsById = new Map(artifact.docs.map(doc => [doc.id, doc]));
    const nodeAliases = [];
    const knownPhrases = new Set();
    const headingPhrases = [];

    for (const doc of artifact.docs) {
        const titlePhrase = phraseOf(doc.title);
        if (titlePhrase) knownPhrases.add(titlePhrase);
        headingPhrases.push(titlePhrase);
        if (doc.nodeId) {
            const aliases = new Set([doc.nodeId, doc.nodeName, ...(doc.aliases ?? [])]
                .filter(Boolean)
                .map(normalizeAlias)
                .filter(a => a.length >= 2));
            for (const alias of aliases) {
                knownPhrases.add(alias);
                nodeAliases.push({ alias, nodeId: doc.nodeId, docId: doc.id });
            }
            knownPhrases.add(phraseOf(doc.nodeId));
        }
    }

    const sections = [];
    const df = new Map();
    for (const source of artifact.sections) {
        const doc = docsById.get(source.docId);
        const titleTokens = tokenize(doc?.title ?? source.docTitle);
        const headingTokens = tokenize(source.headingPath?.join(' ') ?? source.heading);
        const bodyTokens = tokenize(source.plain);
        const categoryTokens = tokenize(source.category);
        const allTokens = new Set([...titleTokens, ...headingTokens, ...bodyTokens, ...categoryTokens]);
        for (const token of allTokens) df.set(token, (df.get(token) ?? 0) + 1);
        for (const part of source.headingPath ?? [source.heading]) {
            const p = phraseOf(part);
            if (p && p.length >= 3) { knownPhrases.add(p); headingPhrases.push(p); }
        }
        const headingPhrase = phraseOf((source.headingPath ?? [source.heading]).join(' '));
        if (headingPhrase.length >= 3) { knownPhrases.add(headingPhrase); headingPhrases.push(headingPhrase); }
        sections.push({
            source,
            doc,
            phrase: `${phraseOf(source.headingPath?.join(' ') ?? source.heading)} ${phraseOf(source.plain)}`.trim(),
            titleCounts: countTokens(titleTokens),
            headingCounts: countTokens(headingTokens),
            bodyCounts: countTokens(bodyTokens),
            bodyLength: bodyTokens.length,
            categoryCounts: countTokens(categoryTokens),
            allTokens,
        });
    }

    const N = sections.length || 1;
    const avgdl = sections.reduce((sum, s) => sum + s.bodyLength, 0) / N || 1;
    const idf = new Map();
    for (const [token, count] of df) idf.set(token, Math.log(1 + (N - count + 0.5) / (count + 0.5)));

    return {
        artifact,
        docsById,
        sections,
        nodeAliases,
        knownPhrases,
        headingPhrases,
        idf,
        avgdl,
    };
}

function getIndex(artifact = loadedCorpus()) {
    if (cachedIndex && cachedArtifact === artifact) return cachedIndex;
    if (cachedArtifact !== artifact) { cachedArtifact = artifact; cachedIndex = null; }
    cachedIndex = buildIndex(artifact);
    return cachedIndex;
}

function containsPhrase(haystack, needle) {
    if (!needle) return false;
    return ` ${haystack} `.includes(` ${needle} `);
}

function extractNodeCandidates(query) {
    const text = normalizeText(query);
    const candidates = new Set();
    const patterns = [
        /\b(?:the\s+)?([a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*){0,2})\s+nodes?\b/g,
        /\bnodes?\s+(?:called|named)\s+["']?([a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*){0,2})/g,
    ];
    for (const re of patterns) {
        let match;
        while ((match = re.exec(text))) {
            let phrase = match[1].replace(/\s+/g, ' ').trim();
            let previous;
            do {
                previous = phrase;
                phrase = phrase.replace(/^(?:what|how|does|do|is|are|the|a|an|which|why|can|should|where|when|tell|me|about|have|has|got|support|supports|include|includes|contain|contains|offer|offers|use|using|explain|describe|list|show|find|with|for)\s+/, '').trim();
            } while (phrase !== previous);
            if (phrase) candidates.add(phrase);
        }
    }
    return [...candidates];
}

function displayNodeName(candidate, query) {
    const variants = {
        color: 'colou?r', behavior: 'behaviou?r', center: 'cent(?:er|re)', gray: 'gr[ae]y',
        posterize: 'posteris[ez]e', quantize: 'quantis[ez]e', normalize: 'normalis[ez]e',
        config: '(?:config|settings?)', launchpad: 'launchpad',
    };
    const pattern = new RegExp(`\\b${candidate.split(/\s+/).map(word => variants[word] ?? escapeRegex(word)).join('\\s+')}\\b`, 'i');
    const match = String(query).match(pattern);
    if (!match) return candidate.replace(/\b\w/g, c => c.toUpperCase());
    return match[0].split(/\s+/).map(word => word[0] ? word[0].toUpperCase() + word.slice(1) : word).join(' ');
}

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function detectUnsupportedNode(query, index) {
    const candidates = extractNodeCandidates(query);
    for (const candidate of candidates) {
        const words = candidate.split(' ');
        if (words.length === 1 && GENERIC_NODE_WORDS.has(candidate)) continue;
        if (candidate === 'which' || candidate === 'what' || candidate === 'does') continue;
        if (index.knownPhrases.has(candidate)) continue;
        // A phrase like "simulation" or "colour" matches a category page heading/title.
        if (words.length === 1 && [...index.knownPhrases].some(p => p === candidate || p.startsWith(`${candidate} `) || p.endsWith(` ${candidate}`))) continue;
        if (index.nodeAliases.some(a => a.alias === candidate)) continue;
        return displayNodeName(candidate, query);
    }
    return null;
}

function scoreSection(sec, qTokens, qPhrases, idf, avgdl, queryText) {
    let score = 0;
    const matched = new Set();
    const k1 = 1.2;
    const b = 0.65;

    for (const token of qTokens) {
        const idfValue = idf.get(token) ?? 0;
        if (!idfValue) continue;
        const title = sec.titleCounts.get(token) ?? 0;
        const heading = sec.headingCounts.get(token) ?? 0;
        const body = sec.bodyCounts.get(token) ?? 0;
        const category = sec.categoryCounts.get(token) ?? 0;
        if (!title && !heading && !body && !category) continue;
        matched.add(token);
        const bodyNorm = body > 0 ? (body * (k1 + 1)) / (body + k1 * (1 - b + b * (sec.bodyLength / avgdl))) : 0;
        const fieldScore = title * 2.4 + heading * 3.2 + bodyNorm + category * 0.8;
        score += idfValue * fieldScore;
    }
    if (!matched.size) return { score: 0, matched };

    for (const qPhrase of qPhrases) {
        if (qPhrase.length >= 4 && containsPhrase(sec.phrase, qPhrase)) score += 3.5;
    }
    if (sec.source.shared) score *= 0.22;

    // prefer overview/behaviour/parameters over boilerplate tails for node pages
    const heading = phraseOf(sec.source.heading);
    if (heading === 'overview') score *= 1.35;
    else if (heading === 'behaviour' || heading === 'behavior') score *= 1.2;
    else if (heading === 'parameters') score *= 1.08;
    else if (heading === 'limitations and notes' || heading === 'usage example') score *= 0.85;

    return { score, matched };
}

function buildVersionResult(artifact, query) {
    const version = artifact.version;
    const mismatchMatch = String(query).match(/\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/);
    const requestedVersion = mismatchMatch && mismatchMatch[1] !== version ? mismatchMatch[1] : null;
    const text = `This build of Aerolux is version ${version}. The bundled local documentation in this workspace describes version ${version}.`
        + (requestedVersion ? ` The question mentions version ${requestedVersion}; this corpus only covers ${version}, so details for ${requestedVersion} may differ.` : '');
    const passage = {
        id: 'meta#version',
        n: 1,
        docId: 'index',
        docPath: 'index.md',
        docTitle: 'Aerolux documentation',
        nodeId: null,
        heading: 'Documentation version',
        headingPath: ['Aerolux documentation', 'Documentation version'],
        category: 'Docs',
        text,
        plain: text,
        score: 100,
        matchedTerms: ['version'],
    };
    const reference = {
        n: 1,
        docId: 'index',
        docPath: 'index.md',
        title: 'Aerolux documentation',
        heading: 'Documentation version',
        category: 'Docs',
        nodeId: null,
    };
    return {
        query,
        version,
        requestedVersion,
        versionMismatch: !!requestedVersion,
        confident: true,
        insufficientReason: null,
        unsupportedNode: null,
        passages: [passage],
        references: [reference],
        matchedTerms: ['version'],
        coverage: 1,
    };
}

export function searchKnowledge(query, {
    category = null,
    limit = DEFAULT_LIMIT,
    artifact = loadedCorpus(),
} = {}) {
    const rawQuery = String(query ?? '').trim();
    if (!artifact) {
        return {
            query: rawQuery, version: null, confident: false, insufficientReason: 'corpus_not_loaded',
            unsupportedNode: null, passages: [], references: [], matchedTerms: [], coverage: 0,
        };
    }
    const index = getIndex(artifact);
    const version = artifact.version;

    if (!rawQuery) {
        return {
            query: rawQuery, version, confident: false, insufficientReason: 'empty_query',
            unsupportedNode: null, passages: [], references: [], matchedTerms: [], coverage: 0,
        };
    }

    if (VERSION_QUERY_RE.test(rawQuery)) return buildVersionResult(artifact, rawQuery);

    const unsupportedNode = detectUnsupportedNode(rawQuery, index);
    if (unsupportedNode) {
        return {
            query: rawQuery,
            version,
            confident: false,
            insufficientReason: 'unknown_node',
            unsupportedNode,
            passages: [],
            references: [],
            matchedTerms: [],
            coverage: 0,
        };
    }

    const qTokens = [...new Set(tokenize(rawQuery))];
    const qPhrases = [];
    const queryPhrase = phraseOf(rawQuery);
    if (queryPhrase) qPhrases.push(queryPhrase);
    // also test contiguous content chunks (without leading question words)
    const queryWords = queryPhrase.split(' ').filter(Boolean);
    if (queryWords.length > 3) qPhrases.push(queryWords.slice(1).join(' '));

    if (!qTokens.length) {
        return {
            query: rawQuery, version, confident: false, insufficientReason: 'empty_query',
            unsupportedNode: null, passages: [], references: [], matchedTerms: [], coverage: 0,
        };
    }

    const filter = category ? normalizeText(category).trim() : null;
    const scored = [];
    for (const sec of index.sections) {
        if (filter) {
            const hay = normalizeText(`${sec.source.category} ${sec.source.docPath}`);
            if (!hay.includes(filter)) continue;
        }
        const { score, matched } = scoreSection(sec, qTokens, qPhrases, index.idf, index.avgdl, rawQuery);
        if (score > 0) scored.push({ sec, score, matched });
    }

    // only the longest matching node alias/phrase wins
    const aliasMatches = index.nodeAliases
        .filter(entry => entry.alias.length >= 2 && containsPhrase(queryPhrase, entry.alias))
        .map(entry => ({ ...entry, words: entry.alias.split(' ').length, exact: entry.alias === queryPhrase }));
    const maxAliasWords = aliasMatches.reduce((max, entry) => Math.max(max, entry.words), 0);
    const winningAliases = aliasMatches.filter(entry => entry.words === maxAliasWords);
    for (const { docId, words, exact } of winningAliases) {
        const boost = exact ? 4.2 : 1.8 + words * 1.4;
        for (const item of scored) {
            if (item.sec.source.docId === docId) {
                item.score *= item.sec.source.shared ? boost * 0.6 : boost;
                for (const token of qTokens) item.matched.add(token);
            }
        }
    }

    if (winningAliases.length > 0) {
        const aliasDocIds = new Set(winningAliases.map(entry => entry.docId));
        const aliasDocInScope = scored.some(item => aliasDocIds.has(item.sec.source.docId));
        if (!aliasDocInScope) scored.length = 0;
    }

    scored.sort((a, b) => b.score - a.score || a.sec.source.id.localeCompare(b.sec.source.id));
    const top = scored.slice(0, Math.max(1, Math.min(12, limit * 3)));
    const matchedTop = new Set();
    for (const item of top.slice(0, 3)) for (const token of item.matched) matchedTop.add(token);
    const coverage = qTokens.length ? matchedTop.size / qTokens.length : 0;
    const confident = top.length > 0 && coverage >= MIN_CONFIDENCE_COVERAGE && top[0].score >= 0.5;

    if (!confident) {
        return {
            query: rawQuery,
            version,
            confident: false,
            insufficientReason: coverage < MIN_CONFIDENCE_COVERAGE ? 'low_coverage' : 'no_match',
            unsupportedNode: null,
            passages: [],
            references: [],
            matchedTerms: [...matchedTop],
            coverage,
        };
    }

    const selected = top.slice(0, limit);
    const passages = selected.map(({ sec, score, matched }, i) => ({
        n: i + 1,
        id: sec.source.id,
        docId: sec.source.docId,
        docPath: sec.source.docPath,
        docTitle: sec.source.docTitle,
        nodeId: sec.source.nodeId,
        nodeName: sec.source.nodeName,
        heading: sec.source.heading,
        headingPath: sec.source.headingPath,
        category: sec.source.category,
        text: sec.source.plain.slice(0, MAX_PASSAGE_CHARS),
        score: Math.round(score * 1000) / 1000,
        matchedTerms: [...matched],
    }));

    const references = [];
    const seenDocs = new Set();
    for (const p of passages) {
        if (seenDocs.has(p.docPath)) continue;
        seenDocs.add(p.docPath);
        references.push({
            n: references.length + 1,
            docId: p.docId,
            docPath: p.docPath,
            title: p.docTitle,
            heading: p.heading,
            category: p.category,
            nodeId: p.nodeId,
        });
        if (references.length >= 3) break;
    }

    return {
        query: rawQuery,
        version,
        confident: true,
        insufficientReason: null,
        unsupportedNode: null,
        passages,
        references,
        matchedTerms: [...matchedTop],
        coverage,
    };
}

export function knowledgeVersion(artifact = loadedCorpus()) {
    return artifact?.version ?? indexDocument.version;
}

export function knowledgeStats(artifact = loadedCorpus()) {
    return {
        version: artifact?.version ?? null,
        documents: artifact?.documentCount ?? artifact?.docs?.length ?? 0,
        sections: artifact?.sectionCount ?? artifact?.sections?.length ?? 0,
    };
}

export function getDocument(docPathOrId, artifact = loadedCorpus()) {
    const key = String(docPathOrId ?? '').replace(/^docs\//, '').replace(/^\/+/, '');
    const id = key.replace(/\.md$/, '');
    if (!artifact) {
        const doc = indexDocument.doc;
        return doc && (doc.path === key || doc.id === id) ? doc : null;
    }
    return artifact.docs.find(doc => doc.path === key || doc.id === id) ?? null;
}

export function getDocumentSections(docPathOrId, artifact = loadedCorpus()) {
    const doc = getDocument(docPathOrId, artifact);
    if (!doc || !artifact) return [];
    const ids = new Set(doc.sectionIds ?? []);
    return artifact.sections.filter(section => section.docId === doc.id || ids.has(section.id));
}

export function listDocCategories(artifact = loadedCorpus()) {
    if (!artifact) return [];
    const counts = new Map();
    for (const doc of artifact.docs) counts.set(doc.section, (counts.get(doc.section) ?? 0) + 1);
    return [...counts.entries()].map(([id, count]) => ({ id, count }));
}

export function formatKnowledgePrompt(knowledge, { maxPassages = 4 } = {}) {
    if (!knowledge) return '';
    const lines = [`Local Aerolux documentation corpus, version ${knowledge.version} (bundled; no network).`];
    if (!knowledge.confident) {
        if (knowledge.unsupportedNode) {
            lines.push(`No documentation entry was found for "${knowledge.unsupportedNode}" or a node by that name in version ${knowledge.version}.`);
        } else {
            lines.push(`No confident documentation match was found for this question in version ${knowledge.version}.`);
        }
        lines.push('If the question asks about a node or feature that is not in the excerpts, say clearly that the Aerolux documentation for this version does not cover it. Do not invent node names, parameters, features, or steps. You may still answer from the live application context if it directly proves the point.');
        return lines.join('\n');
    }
    lines.push('Use the documentation excerpts below as the primary source. Cite supporting excerpts inline with [n]. If the excerpts do not answer the question, say so instead of guessing.');
    for (const p of (knowledge.passages ?? []).slice(0, maxPassages)) {
        lines.push(`[${p.n}] ${p.docTitle} — ${(p.headingPath ?? [p.heading]).join(' > ')} (${p.docPath})\n${p.text}`);
    }
    if (knowledge.references?.length) {
        lines.push(`References: ${knowledge.references.map(r => `[${r.n}] ${r.title} (${r.docPath})`).join('; ')}`);
    }
    return lines.join('\n\n');
}

export function selectReferencesForAnswer(knowledge, answer = '') {
    if (!knowledge?.references?.length) return [];
    const cited = new Set();
    for (const m of String(answer ?? '').matchAll(/\[(\d+)\]/g)) cited.add(Number(m[1]));
    if (!cited.size) return knowledge.references.slice(0, 3);
    const picked = knowledge.references.filter(r => cited.has(r.n));
    return picked.length ? picked : knowledge.references.slice(0, 3);
}

export function insufficientAnswerNote(knowledge) {
    if (!knowledge || knowledge.confident) return null;
    if (knowledge.unsupportedNode) {
        return `I could not find "${knowledge.unsupportedNode}" in the Aerolux ${knowledge.version} documentation. I will not guess about nodes or features that are not documented.`;
    }
    return `I could not find a confident match in the bundled Aerolux ${knowledge.version} documentation for this question.`;
}
