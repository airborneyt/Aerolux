#!/usr/bin/env node
// builds the offline Airbot knowledge artifact from the docs/ tree

import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, resolve, basename, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDocsNavigation } from '../src/lib/aerolux/docs/navigation.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DOCS_DIR = join(ROOT, 'docs');
const OUT_FILE = join(ROOT, 'src/lib/aerolux/airbot/knowledge/corpus.js');
const PACKAGE_FILE = join(ROOT, 'package.json');

const NODE_ALIAS_EXTRAS = {
    hueShift: ['hue rotation', 'rotate hue', 'colour cycle'],
    satMult: ['saturation', 'sat mult', 'saturation multiplier'],
    gameOfLife: ['conway', 'conways game of life'],
    reactionDiffusion: ['reaction diffusion', 'gray scott', 'grey scott'],
    timeRemap: ['time warp'],
    groupInputB: ['group input b'],
    clipImport: ['midi import', 'clip import'],
    noteNode: ['note', 'notes'],
    posterise: ['posterize', 'posterise'],
    quantise: ['quantize', 'quantise'],
};

const BRITISH_AMERICAN = [
    ['colour', 'color'], ['colourful', 'colorful'], ['behaviour', 'behavior'],
    ['posterise', 'posterize'], ['quantise', 'quantize'], ['normalise', 'normalize'],
    ['centre', 'center'], ['grey', 'gray'], ['visualise', 'visualize'],
    ['customise', 'customize'], ['organise', 'organize'], ['recognise', 'recognize'],
];

function walk(dir, out = []) {
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) walk(full, out);
        else if (st.isFile() && entry.endsWith('.md')) out.push(full);
    }
    return out;
}

function toPosix(p) { return p.split(sep).join('/'); }

function slugify(text) {
    return String(text ?? '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'section';
}

function camelSplit(value) {
    return String(value ?? '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[-_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function stripMarkdown(md) {
    let text = String(md ?? '');
    // fenced code: keep the code text, drop the fence markers
    text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_m, code) => ` ${code} `);
    text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    text = text.replace(/`([^`]*)`/g, '$1');
    text = text.replace(/^#{1,6}\s+/gm, '');
    text = text.replace(/^\s*[-*+]\s+/gm, '');
    text = text.replace(/^\s*\d+\.\s+/gm, '');
    text = text.replace(/^\s*>\s?/gm, '');
    text = text.replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/gm, '');
    text = text.replace(/\|/g, ' ');
    text = text.replace(/[*_~]{1,3}/g, '');
    text = text.replace(/[ \t]+/g, ' ');
    text = text.replace(/\n{3,}/g, '\n\n');
    return text.trim();
}

function metadataValue(markdown, label) {
    const line = markdown.split('\n').find(row => /^\s*(?:Category|Node ID|Kind):/i.test(row)) ?? '';
    for (const part of line.split('|')) {
        const match = part.match(new RegExp(`^\\s*${label}\\s*:\\s*\`?([^\`]+?)\`?\\s*$`, 'i'));
        if (match) return match[1].trim();
    }
    return null;
}

function nodeAliases({ nodeId, nodeName, slug }) {
    const out = new Set();
    const add = value => {
        const v = String(value ?? '').replace(/\s+/g, ' ').trim();
        if (!v) return;
        out.add(v);
        const lower = v.toLowerCase();
        out.add(lower);
        for (const [a, b] of BRITISH_AMERICAN) {
            if (lower.includes(a)) out.add(lower.split(a).join(b));
            if (lower.includes(b)) out.add(lower.split(b).join(a));
        }
    };
    if (nodeId) { add(nodeId); add(camelSplit(nodeId)); }
    if (nodeName) add(nodeName);
    if (slug) { add(slug); add(slug.replace(/-/g, ' ')); }
    for (const extra of NODE_ALIAS_EXTRAS[nodeId] ?? []) add(extra);
    return [...out].filter(Boolean);
}

function splitSections(markdown, docTitle) {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const sections = [];
    let inFence = false;
    let current = null;
    let stack = []; // { level, heading }
    let preamble = [];

    const pushCurrent = () => {
        if (!current) return;
        const raw = current.lines.join('\n').trim();
        if (raw) {
            sections.push({
                heading: current.heading,
                level: current.level,
                headingPath: current.headingPath,
                raw,
            });
        }
        current = null;
    };

    for (const line of lines) {
        if (/^\s*```/.test(line)) inFence = !inFence;
        const headingMatch = !inFence ? line.match(/^(#{1,4})\s+(.+?)\s*#*$/s) : null;
        if (headingMatch) {
            const level = headingMatch[1].length;
            const text = headingMatch[2].trim();
            if (level === 1) {
                // document title (already captured separately)
                continue;
            }
            pushCurrent();
            stack = stack.filter(item => item.level < level);
            stack.push({ level, heading: text });
            current = { heading: text, level, headingPath: stack.map(i => i.heading), lines: [] };
            continue;
        }
        if (current) current.lines.push(line);
        else preamble.push(line);
    }
    pushCurrent();

    // preamble text (outside metadata line) is searchable and part of the doc
    const preambleText = preamble.join('\n')
        .split('\n')
        .filter(line => !/^\s*(Category|Node ID|Kind):/i.test(line))
        .join('\n')
        .trim();
    if (preambleText) {
        sections.unshift({
            heading: docTitle,
            level: 1,
            headingPath: [docTitle],
            raw: preambleText,
        });
    }
    if (!sections.length) {
        sections.push({ heading: docTitle, level: 1, headingPath: [docTitle], raw: markdown.trim() });
    }
    return sections;
}

function docCategory(docPath) {
    const parts = docPath.split('/');
    const top = parts[0];
    if (parts[0] === 'kinetic' && parts[1] === 'nodes') {
        const subgroup = parts.length > 3 ? parts[2] : (parts[2] === 'index.md' ? 'nodes' : parts[2]?.replace(/\.md$/, ''));
        return `Kinetic Nodes / ${subgroup ? subgroup.charAt(0).toUpperCase() + subgroup.slice(1) : 'Reference'}`;
    }
    const labels = {
        airbot: 'Airbot', ambience: 'Ambience', compatibility: 'Compatibility',
        'getting-started': 'Getting Started', kinetic: 'Kinetic', midi: 'MIDI',
        reference: 'Reference', stage: 'Stage', troubleshooting: 'Troubleshooting',
        velocity: 'Velocity',
    };
    return labels[top] ?? (top ? top.charAt(0).toUpperCase() + top.slice(1) : 'Docs');
}

function parseDoc(file) {
    const rel = toPosix(relative(DOCS_DIR, file));
    const markdown = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const titleMatch = markdown.match(/^#\s+(.+?)\s*$/m);
    const title = titleMatch ? titleMatch[1].trim() : rel.replace(/\.md$/, '');
    const nodeId = metadataValue(markdown, 'Node ID');
    const nodeCategory = metadataValue(markdown, 'Category');
    const kind = metadataValue(markdown, 'Kind');
    let nodeName = null;
    if (nodeId) nodeName = title.replace(/\s+node\s*$/i, '').trim();
    const slug = basename(rel, '.md');
    const isNodePage = !!nodeId && rel.startsWith('kinetic/nodes/');
    const section = rel.split('/')[0];
    const id = rel.replace(/\.md$/, '');
    const aliases = isNodePage ? nodeAliases({ nodeId, nodeName, slug }) : [];
    return {
        id, path: rel, title, category: docCategory(rel), section,
        nodeId, nodeName, nodeCategory, kind, slug, isNodePage,
        aliases,
        markdown,
        rawSections: splitSections(markdown, title),
    };
}

export function buildKnowledgeArtifact({ root = ROOT, version = null } = {}) {
    const docsDir = join(root, 'docs');
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const resolvedVersion = version ?? pkg.version;
    const files = walk(docsDir).sort();
    const docs = files.map(parseDoc);

    const sections = [];
    const sharedCounts = new Map();
    const normalizeShared = text => text.replace(/\s+/g, ' ').trim().toLowerCase();
    for (const doc of docs) {
        doc.sections = [];
        for (const sec of doc.rawSections) {
            const plain = stripMarkdown(sec.raw);
            if (!plain) continue;
            const anchor = slugify(sec.heading);
            const sectionId = `${doc.id}#${anchor}`;
            const key = normalizeShared(plain);
            if (plain.length > 80) sharedCounts.set(key, (sharedCounts.get(key) ?? 0) + 1);
            const record = {
                id: sectionId,
                docId: doc.id,
                docPath: doc.path,
                docTitle: doc.title,
                nodeId: doc.nodeId,
                nodeName: doc.nodeName,
                heading: sec.heading,
                headingPath: sec.headingPath,
                level: sec.level,
                category: doc.category,
                plain,
                shared: false,
            };
            doc.sections.push(record);
            sections.push(record);
        }
        delete doc.rawSections;
    }
    for (const sec of sections) {
        if (sec.plain.length > 80 && (sharedCounts.get(normalizeShared(sec.plain)) ?? 0) >= 4) sec.shared = true;
    }

    const docsOut = docs.map(doc => ({
        id: doc.id,
        path: doc.path,
        title: doc.title,
        category: doc.category,
        section: doc.section,
        nodeId: doc.nodeId,
        nodeName: doc.nodeName,
        nodeCategory: doc.nodeCategory,
        kind: doc.kind,
        aliases: doc.aliases,
        markdown: doc.markdown,
        sectionIds: doc.sections.map(s => s.id),
    }));

    return {
        format: 1,
        version: resolvedVersion,
        source: 'docs/',
        documentCount: docsOut.length,
        sectionCount: sections.length,
        docs: docsOut,
        sections,
    };
}

export function writeKnowledgeArtifact({ root = ROOT, outFile = null } = {}) {
    const artifact = buildKnowledgeArtifact({ root });
    const target = outFile ?? join(root, 'src/lib/aerolux/airbot/knowledge/corpus.js');
    mkdirSync(dirname(target), { recursive: true });
    const body = target.endsWith('.js')
        ? `// Generated by scripts/build-knowledge.mjs from docs/. Do not edit by hand.\nexport default ${JSON.stringify(artifact)};\n`
        : `${JSON.stringify(artifact)}\n`;
    writeFileSync(target, body);
    if (target.endsWith('corpus.js')) {
        const indexDoc = artifact.docs.find(doc => doc.path === 'index.md') ?? null;
        const directory = dirname(target);
        const generated = value => `// Generated by scripts/build-knowledge.mjs from docs/. Do not edit by hand.\nexport default ${JSON.stringify(value)};\n`;
        writeFileSync(join(directory, 'index-document.js'), generated({ version: artifact.version, doc: indexDoc }));
        const sidebar = nodes => nodes.map(({ type, id, title, titleKey, path, nodeId, count, children }) => ({
            type, id, title, titleKey, path, nodeId, count,
            ...(children ? { children: sidebar(children) } : {}),
        }));
        writeFileSync(join(directory, 'docs-navigation.js'), generated(sidebar(buildDocsNavigation(artifact))));
    }
    return { artifact, outFile: target };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const pkg = JSON.parse(readFileSync(PACKAGE_FILE, 'utf8'));
    const { artifact, outFile } = writeKnowledgeArtifact({ root: ROOT, outFile: OUT_FILE });
    const bytes = statSync(outFile).size;
    console.log(`✓ knowledge artifact: ${artifact.documentCount} docs, ${artifact.sectionCount} sections, v${artifact.version} (${(bytes / 1024).toFixed(1)} KB) → ${relative(ROOT, outFile)}`);
    if (pkg.version !== artifact.version) {
        console.error(`version mismatch: package ${pkg.version} != artifact ${artifact.version}`);
        process.exit(1);
    }
}
