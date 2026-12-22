// src/lib/aerolux/docs/markdown.js
// markdown parser for the library
//
// supported blocks: ATX/setext headings, paragraphs, nested ordered and
// unordered lists (including task items), fenced code, tables, blockquotes
// and horizontal rules. supported inline spans: text, code, strong, emphasis,
// strikethrough, links, images and autolinks

import { docSlugify } from '../airbot/knowledge/docViewer.js';

const ESCAPABLE = new Set('\\`*_{}[]()#+-.!|~<>'.split(''));

// urls, document paths and deep links ––––––––––––––––––––––––––––––

export function normalizeDocPath(value) {
    const raw = String(value ?? '').replace(/\\/g, '/').trim();
    if (!raw) return '';
    let path = raw.replace(/^docs\//, '').replace(/^\/+/, '');
    const segments = [];
    for (const segment of path.split('/')) {
        if (!segment || segment === '.') continue;
        if (segment === '..') segments.pop();
        else segments.push(segment);
    }
    path = segments.join('/');
    if (!path) return '';
    if (!path.endsWith('.md')) {
        if (path.endsWith('/')) path = `${path}index.md`;
        else if (!path.includes('.')) path = `${path}/index.md`;
        else path = `${path}.md`;
    }
    return path;
}

export function parseDocSubPath(subPath) {
    const raw = String(subPath ?? '').trim();
    if (!raw) return { path: 'index.md', anchor: null };
    const hash = raw.indexOf('#');
    const pathPart = hash === -1 ? raw : raw.slice(0, hash);
    const anchorPart = hash === -1 ? '' : raw.slice(hash + 1);
    let anchor = null;
    if (anchorPart) {
        try { anchor = decodeURIComponent(anchorPart); }
        catch { anchor = anchorPart; }
    }
    return {
        path: normalizeDocPath(pathPart) || 'index.md',
        anchor: anchor || null,
    };
}

export function safeProtocol(href) {
    const value = String(href ?? '').trim();
    if (!value) return null;
    if (/^(javascript|vbscript|file|data):/i.test(value)) {
        if (/^data:image\/(?:png|gif|jpe?g|webp|avif);/i.test(value)) return value;
        return null;
    }
    return value;
}

/**
 * resolve a markdown link against the document that contains it
 * returns one of:
 *   { kind: 'doc', path, anchor }
 *   { kind: 'anchor', path, anchor }
 *   { kind: 'external', href }
 *   { kind: 'invalid', href }
 */
export function resolveDocHref(currentPath, href) {
    const raw = String(href ?? '').trim();
    if (!raw) return { kind: 'invalid', href: raw };
    const safe = safeProtocol(raw);
    if (safe === null) return { kind: 'invalid', href: raw };

    if (/^https?:\/\//i.test(safe) || /^mailto:/i.test(safe)) {
        return { kind: 'external', href: safe };
    }
    if (safe.startsWith('//')) return { kind: 'invalid', href: raw };
    if (/^[a-z][a-z0-9+.-]*:/i.test(safe)) return { kind: 'invalid', href: raw };
    if (safe.startsWith('#')) {
        let anchor = safe.slice(1);
        try { anchor = decodeURIComponent(anchor); } catch {}
        return { kind: 'anchor', path: normalizeDocPath(currentPath), anchor: anchor || null };
    }

    const hash = safe.indexOf('#');
    const pathPart = (hash === -1 ? safe : safe.slice(0, hash)).replace(/\?.*$/, '');
    const anchorPart = hash === -1 ? '' : safe.slice(hash + 1);
    let anchor = null;
    if (anchorPart) {
        try { anchor = decodeURIComponent(anchorPart); }
        catch { anchor = anchorPart; }
    }

    const base = currentPath && currentPath.includes('/')
        ? currentPath.slice(0, currentPath.lastIndexOf('/') + 1)
        : '';
    let target = pathPart;
    if (target.startsWith('/')) target = target.slice(1);
    else target = `${base}${target}`;
    const path = normalizeDocPath(target);
    if (!path) return { kind: 'invalid', href: raw };
    return {
        kind: path === normalizeDocPath(currentPath) ? 'anchor' : 'doc',
        path,
        anchor: anchor || null,
    };
}

export function docHref(path, anchor = null) {
    const base = `#${normalizeDocPath(path)}`;
    return anchor ? `${base}#${encodeURIComponent(anchor)}` : base;
}

// inline parser ––––––––––––––––––––––––––––––––––––––––––––––––––––

export function parseInline(input) {
    const src = String(input ?? '')
        .replace(/\r\n/g, '\n')
        .replace(/\s*\n\s*/g, ' ');
    const nodes = [];
    let text = '';
    const pushText = () => {
        if (text) {
            nodes.push({ type: 'text', value: text });
            text = '';
        }
    };

    let i = 0;
    while (i < src.length) {
        const ch = src[i];

        if (ch === '\\' && i + 1 < src.length && ESCAPABLE.has(src[i + 1])) {
            text += src[i + 1];
            i += 2;
            continue;
        }

        if (ch === '`') {
            let run = 1;
            while (src[i + run] === '`') run++;
            const marker = '`'.repeat(run);
            const end = src.indexOf(marker, i + run);
            if (end > -1) {
                pushText();
                let code = src.slice(i + run, end).replace(/\n/g, ' ');
                if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim()) {
                    code = code.slice(1, -1);
                }
                nodes.push({ type: 'code', value: code });
                i = end + run;
                continue;
            }
            text += marker;
            i += run;
            continue;
        }

        if (ch === '*' || ch === '_') {
            const double = src[i + 1] === ch;
            const marker = double ? ch + ch : ch;
            if (ch === '_' && i > 0 && /[\p{L}\p{N}]/u.test(src[i - 1])
                && /[\p{L}\p{N}]/u.test(src[i + 1] ?? '')) {
                text += ch;
                i += 1;
                continue;
            }
            // A delimiter may not open after whitespace or close before it.
            if (!src[i + marker.length] || /\s/.test(src[i + marker.length])) {
                text += marker;
                i += marker.length;
                continue;
            }
            const end = findEmphasisClose(src, i + marker.length, marker, ch);
            if (end > i + marker.length && !/\s/.test(src[end - 1])) {
                pushText();
                nodes.push({
                    type: double ? 'strong' : 'em',
                    children: parseInline(src.slice(i + marker.length, end)),
                });
                i = end + marker.length;
                continue;
            }
            text += marker;
            i += marker.length;
            continue;
        }

        if (ch === '~' && src[i + 1] === '~') {
            const end = src.indexOf('~~', i + 2);
            if (end > i + 2) {
                pushText();
                nodes.push({ type: 'del', children: parseInline(src.slice(i + 2, end)) });
                i = end + 2;
                continue;
            }
        }

        if (ch === '!' && src[i + 1] === '[') {
            const link = parseLinkAt(src, i + 1);
            if (link) {
                const safe = safeProtocol(link.href);
                pushText();
                if (safe === null) nodes.push({ type: 'text', value: link.label });
                else {
                    nodes.push({
                        type: 'image',
                        href: safe,
                        title: link.title,
                        alt: inlineToText(parseInline(link.label)),
                    });
                }
                i = link.end;
                continue;
            }
        }

        if (ch === '[') {
            const link = parseLinkAt(src, i);
            if (link) {
                const safe = safeProtocol(link.href);
                pushText();
                if (safe === null) nodes.push({ type: 'text', value: link.label });
                else {
                    nodes.push({
                        type: 'link',
                        href: safe,
                        title: link.title,
                        children: parseInline(link.label),
                    });
                }
                i = link.end;
                continue;
            }
        }

        if (ch === '<') {
            const auto = src.slice(i).match(/^<((?:https?:\/\/|mailto:)[^>\s]+)>/i);
            if (auto) {
                pushText();
                nodes.push({
                    type: 'link',
                    href: auto[1],
                    title: null,
                    children: [{ type: 'text', value: auto[1] }],
                });
                i += auto[0].length;
                continue;
            }
        }

        text += ch;
        i += 1;
    }

    pushText();
    return mergeText(nodes);
}

function findEmphasisClose(src, from, marker, ch) {
    let idx = from;
    while ((idx = src.indexOf(marker, idx)) !== -1) {
        if (src[idx - 1] === '\\') {
            idx += marker.length;
            continue;
        }
        if (marker.length === 1 && (src[idx - 1] === ch || src[idx + 1] === ch)) {
            idx += 1;
            continue;
        }
        return idx;
    }
    return -1;
}

function parseLinkAt(src, start) {
    if (src[start] !== '[') return null;
    let depth = 0;
    let i = start;
    for (; i < src.length; i++) {
        const ch = src[i];
        if (ch === '\\') { i += 1; continue; }
        if (ch === '[') depth += 1;
        else if (ch === ']') {
            depth -= 1;
            if (depth === 0) break;
        }
    }
    if (depth !== 0) return null;
    const label = src.slice(start + 1, i);
    let j = i + 1;
    while (j < src.length && /\s/.test(src[j])) j++;
    if (src[j] !== '(') return null;

    let k = j + 1;
    let parens = 1;
    let angle = false;
    let raw = '';
    for (; k < src.length; k++) {
        const ch = src[k];
        if (ch === '\\') {
            raw += ch + (src[k + 1] ?? '');
            k += 1;
            continue;
        }
        if (ch === '<' && parens === 1) {
            angle = true;
            raw += ch;
            continue;
        }
        if (ch === '>' && angle) {
            angle = false;
            raw += ch;
            continue;
        }
        if (!angle && ch === '(') {
            parens += 1;
            raw += ch;
            continue;
        }
        if (!angle && ch === ')') {
            parens -= 1;
            if (parens === 0) break;
            raw += ch;
            continue;
        }
        raw += ch;
    }
    if (parens !== 0) return null;

    const destination = splitLinkDestination(raw);
    if (!destination.href) return null;
    return { label, href: destination.href, title: destination.title, end: k + 1 };
}

function splitLinkDestination(raw) {
    let value = String(raw ?? '').trim();
    let href = '';
    let rest = '';
    if (value.startsWith('<')) {
        const close = value.indexOf('>');
        if (close === -1) return { href: '', title: null };
        href = value.slice(1, close).trim();
        rest = value.slice(close + 1).trim();
    } else {
        let depth = 0;
        let cut = value.length;
        for (let i = 0; i < value.length; i++) {
            const ch = value[i];
            if (ch === '\\') { i += 1; continue; }
            if (ch === '(') depth += 1;
            else if (ch === ')') depth -= 1;
            else if (/\s/.test(ch) && depth === 0) {
                cut = i;
                break;
            }
        }
        href = value.slice(0, cut).trim();
        rest = value.slice(cut).trim();
    }
    let title = null;
    const match = rest.match(/^"([^"]*)"$|^'([^']*)'$|^\(([^)]*)\)$/);
    if (match) title = match[1] ?? match[2] ?? match[3] ?? '';
    return { href: unescapePunctuation(href), title };
}

function unescapePunctuation(value) {
    return String(value ?? '').replace(/\\([\\`*_{}\[\]()#+\-.!|~<>])/g, '$1');
}

function mergeText(nodes) {
    const out = [];
    for (const node of nodes) {
        if (node.type === 'text' && !node.value) continue;
        const previous = out[out.length - 1];
        if (node.type === 'text' && previous?.type === 'text') previous.value += node.value;
        else out.push(node);
    }
    return out;
}

export function inlineToText(nodes) {
    return (nodes ?? []).map(node => {
        if (node.type === 'text' || node.type === 'code') return node.value;
        if (node.type === 'image') return node.alt ?? '';
        if (node.children) return inlineToText(node.children);
        return '';
    }).join('');
}

// block parser –––––––––––––––––––––––––––––––––––––––––––––––––––––

export function parseMarkdown(markdown) {
    const lines = String(markdown ?? '').replace(/\r\n/g, '\n').replace(/\t/g, '    ').split('\n');
    const anchors = new Map();
    const parsed = parseBlocks(lines, anchors);
    return { blocks: parsed.blocks, anchors };
}

export function parseDocument(markdown) {
    const { blocks, anchors } = parseMarkdown(markdown);
    let titleBlock = null;
    let titleIndex = -1;
    for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        if (block.type === 'heading' && block.level === 1) {
            titleBlock = block;
            titleIndex = i;
            break;
        }
    }
    const content = titleIndex >= 0
        ? blocks.slice(0, titleIndex).concat(blocks.slice(titleIndex + 1))
        : blocks;
    const headings = content.filter(block => block.type === 'heading');
    const outline = headings.filter(block => block.level >= 2 && block.level <= 3);
    const firstParagraph = content.find(block => block.type === 'paragraph');
    return {
        blocks: content,
        allBlocks: blocks,
        anchors,
        title: titleBlock?.text ?? null,
        titleAnchor: titleBlock?.anchor ?? null,
        headings,
        outline,
        intro: firstParagraph ? inlineToText(firstParagraph.inline) : '',
    };
}

function parseBlocks(lines, anchors) {
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        if (!line.trim()) { i++; continue; }

        const fence = line.match(/^ {0,3}(`{3,}|~{3,})\s*([^`]*)$/);
        if (fence) {
            const marker = fence[1];
            const language = (fence[2] ?? '').trim().split(/\s+/)[0] ?? '';
            const body = [];
            i++;
            const close = new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`);
            while (i < lines.length && !close.test(lines[i])) body.push(lines[i++]);
            if (i < lines.length) i++;
            blocks.push({ type: 'code', language, text: body.join('\n') });
            continue;
        }

        const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
        if (heading) {
            const level = heading[1].length;
            const inline = parseInline(heading[2]);
            const text = inlineToText(inline);
            blocks.push({
                type: 'heading',
                level,
                inline,
                text,
                anchor: uniqueAnchor(docSlugify(text), anchors),
            });
            i++;
            continue;
        }

        if (i + 1 < lines.length && line.trim()
            && /^ {0,3}(=+|-+)\s*$/.test(lines[i + 1])
            && !isBlockStartLine(lines, i)) {
            const level = lines[i + 1].trim().startsWith('=') ? 1 : 2;
            const inline = parseInline(line);
            const text = inlineToText(inline);
            blocks.push({
                type: 'heading',
                level,
                inline,
                text,
                anchor: uniqueAnchor(docSlugify(text), anchors),
            });
            i += 2;
            continue;
        }

        if (/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
            blocks.push({ type: 'hr' });
            i++;
            continue;
        }

        if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            const table = parseTable(lines, i);
            blocks.push(table.block);
            i = table.next;
            continue;
        }

        if (/^ {0,3}>/.test(line)) {
            const quoteLines = [];
            while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
                quoteLines.push(lines[i].replace(/^ {0,3}>\s?/, ''));
                i++;
            }
            blocks.push({
                type: 'quote',
                blocks: parseBlocks(quoteLines, anchors).blocks,
            });
            continue;
        }

        const list = listMarker(line);
        if (list) {
            const result = parseList(lines, i, list.indent, anchors);
            blocks.push(result.block);
            i = result.next;
            continue;
        }

        const parts = [];
        while (i < lines.length && lines[i].trim() && !isBlockStartLine(lines, i)) {
            parts.push(lines[i].trim());
            i++;
        }
        const inline = parseInline(parts.join(' '));
        if (inlineToText(inline)) blocks.push({ type: 'paragraph', inline });
    }

    return { blocks };
}

function uniqueAnchor(base, anchors) {
    const root = base || 'section';
    let candidate = root;
    let n = 2;
    while (anchors.has(candidate)) {
        candidate = `${root}-${n}`;
        n += 1;
    }
    anchors.set(candidate, true);
    return candidate;
}

function listMarker(line) {
    const match = String(line ?? '').match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (!match) return null;
    return {
        indent: match[1].length,
        ordered: /^\d/.test(match[2]),
        start: /^\d/.test(match[2]) ? Number.parseInt(match[2], 10) : 1,
        content: match[3],
    };
}

function parseList(lines, start, baseIndent, anchors) {
    const first = listMarker(lines[start]);
    const ordered = first.ordered;
    const items = [];
    let i = start;

    while (i < lines.length) {
        const marker = listMarker(lines[i]);
        if (!marker || marker.indent !== baseIndent || marker.ordered !== ordered) break;

        const blocks = [];
        let content = marker.content;
        let task = null;
        const taskMatch = content.match(/^\[([ xX])\]\s+(.*)$/);
        if (taskMatch) {
            task = taskMatch[1].toLowerCase() === 'x';
            content = taskMatch[2];
        }

        const paragraphParts = [content];
        i += 1;

        while (i < lines.length) {
            if (!lines[i].trim()) {
                let next = i + 1;
                while (next < lines.length && !lines[next].trim()) next++;
                const nextMarker = next < lines.length ? listMarker(lines[next]) : null;
                if (nextMarker && nextMarker.indent > baseIndent) {
                    i = next;
                    continue;
                }
                break;
            }
            const nextMarker = listMarker(lines[i]);
            if (nextMarker) break;
            if (isBlockStartLine(lines, i)) break;
            paragraphParts.push(lines[i].trim());
            i += 1;
        }

        blocks.push({ type: 'paragraph', inline: parseInline(paragraphParts.join(' ')) });

        while (i < lines.length) {
            const nextMarker = listMarker(lines[i]);
            if (!nextMarker || nextMarker.indent <= baseIndent) break;
            const nested = parseList(lines, i, nextMarker.indent, anchors);
            blocks.push(nested.block);
            i = nested.next;
        }

        items.push({ blocks, checked: task });

        let next = i;
        while (next < lines.length && !lines[next].trim()) next++;
        if (next < lines.length) {
            const nextMarker = listMarker(lines[next]);
            if (nextMarker && nextMarker.indent === baseIndent && nextMarker.ordered === ordered) {
                i = next;
                continue;
            }
        }
        break;
    }

    return {
        block: { type: 'list', ordered, start: first.start, items },
        next: i,
    };
}

function isTableSeparator(line) {
    return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(String(line ?? ''));
}

function splitTableRow(line) {
    let row = String(line ?? '').trim();
    if (row.startsWith('|')) row = row.slice(1);
    if (row.endsWith('|')) row = row.slice(0, -1);
    const cells = [];
    let cell = '';
    let tickRun = 0;
    for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch === '\\' && row[i + 1] === '|') {
            cell += '|';
            i += 1;
            continue;
        }
        if (ch === '`') {
            let run = 1;
            while (row[i + run] === '`') run++;
            if (tickRun === 0) tickRun = run;
            else if (tickRun === run) tickRun = 0;
            cell += '`'.repeat(run);
            i += run - 1;
            continue;
        }
        if (ch === '|' && tickRun === 0) {
            cells.push(cell);
            cell = '';
            continue;
        }
        cell += ch;
    }
    cells.push(cell);
    return cells.map(value => parseInline(value.trim()));
}

function parseTable(lines, start) {
    const headers = splitTableRow(lines[start]);
    const align = parseTableAlign(lines[start + 1], headers.length);
    const rows = [];
    let i = start + 2;
    while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const row = splitTableRow(lines[i]);
        while (row.length < headers.length) row.push([]);
        rows.push(row.slice(0, headers.length));
        i++;
    }
    return { block: { type: 'table', headers, align, rows }, next: i };
}

function parseTableAlign(line, count) {
    const raw = String(line ?? '').trim().replace(/^\|/, '').replace(/\|$/, '');
    return raw.split('|').map(cell => {
        const value = cell.trim();
        if (value.startsWith(':') && value.endsWith(':')) return 'center';
        if (value.endsWith(':')) return 'right';
        return 'left';
    }).slice(0, count);
}

function isBlockStartLine(lines, i) {
    const line = lines[i];
    if (!line.trim()) return true;
    return /^ {0,3}(#{1,6})\s+/.test(line)
        || /^ {0,3}(`{3,}|~{3,})/.test(line)
        || /^ {0,3}>/.test(line)
        || Boolean(listMarker(line))
        || /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)
        || (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]));
}
