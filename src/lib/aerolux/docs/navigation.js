// src/lib/aerolux/docs/navigation.js
// builds the nested documentation navigation tree and search index from the corpus

import { loadedCorpus } from '../airbot/knowledge/retrieval.js';
import { normalizeDocPath, resolveDocHref } from './markdown.js';

const GROUP_ORDER = [
    'overview',
    'getting-started',
    'velocity',
    'kinetic',
    'stage',
    'ambience',
    'airbot',
    'midi',
    'compatibility',
    'reference',
    'troubleshooting',
    'changelogs',
];

const OVERVIEW_PATHS = new Set([
    'index.md',
    'introduction.md',
    'workflow.md',
    'faq.md',
]);

let cachedNavArtifact = null;
let cachedNav = null;

// restore the navigation context for the small bundled sidebar manifest
export function prepareDocsNavigation(groups) {
    annotate(groups, []);
    return groups;
}

export function buildDocsNavigation(artifact = loadedCorpus()) {
    if (cachedNav && cachedNavArtifact === artifact) return cachedNav;

    const docs = Array.isArray(artifact?.docs) ? artifact.docs : [];
    const buckets = new Map();

    for (const doc of docs) {
        let groupId;
        if (OVERVIEW_PATHS.has(doc.path)) groupId = 'overview';
        else groupId = doc.path.split('/')[0] || 'overview';
        if (!buckets.has(groupId)) buckets.set(groupId, []);
        buckets.get(groupId).push(doc);
    }

    const ids = [
        ...GROUP_ORDER.filter(id => buckets.has(id)),
        ...[...buckets.keys()].filter(id => !GROUP_ORDER.includes(id)).sort(),
    ];

    const groups = ids.map(id => buildTopGroup(id, buckets.get(id) ?? []));
    annotate(groups, []);
    cachedNavArtifact = artifact;
    cachedNav = groups;
    return groups;
}

function buildTopGroup(id, docs) {
    if (id === 'overview') {
        const indexDoc = docs.find(doc => doc.path === 'index.md') ?? null;
        const rest = docs.filter(doc => doc.path !== indexDoc?.path);
        return makeGroup({
            id,
            titleKey: 'docs.groupStart',
            title: indexDoc?.title ?? 'Start here',
            path: indexDoc?.path ?? null,
            children: buildChildren(rest, '', indexDoc),
            docs,
        });
    }

    const prefix = `${id}/`;
    const indexDoc = docs.find(doc => doc.path === `${prefix}index.md`) ?? null;
    return makeGroup({
        id,
        title: indexDoc?.title ?? humanize(id),
        path: indexDoc?.path ?? null,
        children: buildChildren(docs, prefix, indexDoc),
        docs,
    });
}

function makeGroup({ id, title, titleKey = null, path = null, children = [], docs = [] }) {
    return {
        type: 'group',
        id,
        title,
        titleKey,
        path,
        children,
        count: docs.length,
        sortKey: path ?? `${id}/index.md`,
    };
}

function buildChildren(docs, prefix, orderDoc) {
    const direct = [];
    const folders = new Map();

    for (const doc of docs) {
        if (prefix && doc.path === `${prefix}index.md`) continue;
        const relative = doc.path.slice(prefix.length);
        if (!relative) continue;
        const slash = relative.indexOf('/');
        if (slash === -1) {
            direct.push(docNode(doc));
            continue;
        }
        const folder = relative.slice(0, slash);
        if (!folders.has(folder)) folders.set(folder, []);
        folders.get(folder).push(doc);
    }

    const nodes = [];
    for (const [folder, folderDocs] of folders) {
        const folderPrefix = `${prefix}${folder}/`;
        const indexDoc = folderDocs.find(doc => doc.path === `${folderPrefix}index.md`) ?? null;
        nodes.push(makeGroup({
            id: folderPrefix.slice(0, -1),
            title: indexDoc?.title ?? humanize(folder),
            path: indexDoc?.path ?? null,
            children: buildChildren(folderDocs, folderPrefix, indexDoc),
            docs: folderDocs,
        }));
    }
    nodes.push(...direct);

    return sortNodes(nodes, orderDoc);
}

function docNode(doc) {
    return {
        type: 'doc',
        id: doc.path,
        path: doc.path,
        title: doc.title,
        nodeId: doc.nodeId,
        category: doc.category,
        sortKey: doc.path,
    };
}

function sortNodes(nodes, orderDoc) {
    const order = linkOrder(orderDoc);
    return nodes.sort((a, b) => {
        const aIndex = order.get(a.sortKey);
        const bIndex = order.get(b.sortKey);
        if (aIndex != null || bIndex != null) {
            if (aIndex == null) return 1;
            if (bIndex == null) return -1;
            if (aIndex !== bIndex) return aIndex - bIndex;
        }
        return a.title.localeCompare(b.title);
    });
}

function linkOrder(doc) {
    const order = new Map();
    if (!doc) return order;
    let rank = 0;
    for (const match of String(doc.markdown ?? '').matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
        const target = resolveDocHref(doc.path, match[1]);
        if (target.kind !== 'doc' && target.kind !== 'anchor') continue;
        if (!order.has(target.path)) {
            order.set(target.path, rank);
            rank += 1;
        }
    }
    return order;
}

function annotate(nodes, ancestorIds, groupTrail = []) {
    for (const node of nodes) {
        node.ancestors = [...ancestorIds];
        node.groupTrail = [...groupTrail];
        if (node.type === 'group') {
            annotate(node.children, [...ancestorIds, node.id], [...groupTrail, node]);
        }
    }
}

// resolve a wanted document path against the corpus
export function resolveDocPath(input, artifact = loadedCorpus()) {
    const docs = artifact?.docs ?? [];
    const has = path => docs.some(doc => doc.path === path);
    const normalized = normalizeDocPath(input) || 'index.md';
    if (has(normalized)) return normalized;

    if (normalized.endsWith('/index.md')) {
        const flat = `${normalized.slice(0, -'/index.md'.length)}.md`;
        if (has(flat)) return flat;
    }
    if (normalized.endsWith('.md')) {
        const index = `${normalized.slice(0, -3)}/index.md`;
        if (has(index)) return index;
    }
    return normalized;
}

export function findDocNode(groups, path) {
    const target = resolveDocPath(path);
    let found = null;

    function walk(nodes, groupTrail) {
        for (const node of nodes) {
            if (node.path === target) {
                found = {
                    node,
                    groupTrail: node.type === 'group'
                        ? [...groupTrail, node]
                        : [...groupTrail],
                };
                return true;
            }
            if (node.type === 'group' && walk(node.children, [...groupTrail, node])) return true;
        }
        return false;
    }

    walk(groups, []);
    return found;
}

export function ancestorGroupIds(entry) {
    return entry?.node?.ancestors ?? [];
}

export function flattenDocs(groups) {
    const out = [];
    for (const group of groups) {
        if (group.path) out.push({ path: group.path, title: group.title, type: 'group' });
        out.push(...flattenChildren(group.children));
    }
    return out;
}

function flattenChildren(nodes) {
    const out = [];
    for (const node of nodes) {
        if (node.type === 'doc') out.push({ path: node.path, title: node.title, type: 'doc' });
        else {
            if (node.path) out.push({ path: node.path, title: node.title, type: 'group' });
            out.push(...flattenChildren(node.children));
        }
    }
    return out;
}

let cachedIndexArtifact = null;
let cachedSearchIndex = null;

export function buildSearchIndex(artifact = loadedCorpus()) {
    if (cachedSearchIndex && cachedIndexArtifact === artifact) return cachedSearchIndex;
    const sectionsByDoc = new Map();
    for (const section of artifact?.sections ?? []) {
        if (!sectionsByDoc.has(section.docId)) sectionsByDoc.set(section.docId, []);
        sectionsByDoc.get(section.docId).push(section);
    }

    const index = (artifact?.docs ?? []).map(doc => {
        const sections = sectionsByDoc.get(doc.id) ?? [];
        const headings = sections.map(section => section.heading).join(' · ');
        const plain = sections.map(section => section.plain).join('\n');
        const aliases = (doc.aliases ?? []).join(' ');
        const excerpt = sections.find(section => section.level === 1)?.plain
            ?? sections[0]?.plain
            ?? '';
        return {
            doc,
            path: doc.path,
            title: doc.title,
            category: doc.category,
            nodeId: doc.nodeId,
            excerpt: excerpt.replace(/\s+/g, ' ').trim().slice(0, 240),
            haystack: normalizeSearch([
                doc.title,
                doc.path,
                doc.category,
                doc.nodeId,
                doc.nodeName,
                aliases,
                headings,
                plain,
            ].filter(Boolean).join(' ')),
        };
    });

    cachedIndexArtifact = artifact;
    cachedSearchIndex = index;
    return index;
}

export function searchDocs(query, index) {
    const normalized = normalizeSearch(query).trim();
    if (!normalized) return [];
    const terms = normalized.split(/\s+/).filter(Boolean);
    const results = [];

    for (const entry of index ?? []) {
        if (!terms.every(term => entry.haystack.includes(term))) continue;
        const title = normalizeSearch(entry.title);
        const path = normalizeSearch(entry.path);
        let score = 1;
        if (entry.path.endsWith('/index.md')) score -= 30;
        if (entry.path.startsWith('kinetic/nodes/') && !entry.path.endsWith('/index.md')) {
            const pathTerms = normalizeSearch(entry.path).split(/[^a-z0-9]+/);
            if (terms.every(term => pathTerms.includes(term))) score += 120;
        }
        if (title === normalized) score += 140;
        else if (title.startsWith(normalized)) score += 90;
        else if (title.includes(normalized)) score += 55;
        if (path.includes(normalized)) score += 24;
        if (normalizeSearch(entry.category).includes(normalized)) score += 18;
        for (const term of terms) {
            if (title.includes(term)) score += 9;
            score += Math.min(8, entry.haystack.split(term).length - 1);
        }
        results.push({ ...entry, score });
    }

    return results
        .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
        .slice(0, 40);
}

export function normalizeSearch(value) {
    return String(value ?? '')
        .toLowerCase()
        .replace(/colour/g, 'color')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ');
}

function humanize(value) {
    const text = String(value ?? '').replace(/[-_]+/g, ' ').trim();
    return text ? text[0].toUpperCase() + text.slice(1) : 'Documentation';
}
