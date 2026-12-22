// src/lib/aerolux/airbot/knowledge/docViewer.js
// parses bundled Markdown into safe plain-text blocks for the offline doc viewer

export function docSlugify(text) {
    return String(text ?? '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'section';
}

export function inlineText(value) {
    let text = String(value ?? '');
    text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    text = text.replace(/`([^`]*)`/g, '$1');
    text = text.replace(/(\*\*|__)(.*?)\1/g, '$2');
    text = text.replace(/(\*|_)([^*_]+)\1/g, '$2');
    text = text.replace(/~~(.*?)~~/g, '$1');
    text = text.replace(/\\([\\`*_{}[\]()#+\-.!|])/g, '$1');
    return text.replace(/\s+/g, ' ').trim();
}

function splitTableRow(line) {
    let row = line.trim();
    if (row.startsWith('|')) row = row.slice(1);
    if (row.endsWith('|')) row = row.slice(0, -1);
    return row.split('|').map(cell => inlineText(cell));
}

function isTableSeparator(line) {
    return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function isBlockStart(lines, i) {
    const line = lines[i];
    return !line.trim()
        || /^\s*```/.test(line)
        || /^#{1,6}\s+/.test(line)
        || /^\s*>/.test(line)
        || /^\s*([-*+]|\d+\.)\s+/.test(line)
        || /^\s*([-*_])\1{2,}\s*$/.test(line)
        || (line.trim().startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]));
}

export function parseMarkdownBlocks(markdown) {
    const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { i++; continue; }

        const fence = line.match(/^\s*```\s*([\w-]*)\s*$/);
        if (fence) {
            const language = fence[1] || '';
            const body = [];
            i++;
            while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) body.push(lines[i++]);
            if (i < lines.length) i++;
            blocks.push({ type: 'code', language, text: body.join('\n') });
            continue;
        }

        const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
        if (heading) {
            const text = inlineText(heading[2]);
            blocks.push({ type: 'heading', level: heading[1].length, text, anchor: docSlugify(text) });
            i++;
            continue;
        }

        if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
            blocks.push({ type: 'hr' });
            i++;
            continue;
        }

        if (line.trim().startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            const headers = splitTableRow(line);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(splitTableRow(lines[i++]));
            blocks.push({ type: 'table', headers, rows });
            continue;
        }

        if (/^\s*>/.test(line)) {
            const parts = [];
            while (i < lines.length && /^\s*>/.test(lines[i])) parts.push(lines[i++].replace(/^\s*>\s?/, ''));
            blocks.push({ type: 'quote', text: inlineText(parts.join(' ')) });
            continue;
        }

        if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
            const ordered = /^\s*\d+\./.test(line);
            const items = [];
            while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
                let item = lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, '');
                i++;
                while (i < lines.length && lines[i].trim() && !isBlockStart(lines, i)) {
                    item += ` ${lines[i].trim()}`;
                    i++;
                }
                items.push(inlineText(item));
            }
            blocks.push({ type: 'list', ordered, items });
            continue;
        }

        const parts = [];
        while (i < lines.length && !isBlockStart(lines, i)) parts.push(lines[i++].trim());
        const text = inlineText(parts.join(' '));
        if (text) blocks.push({ type: 'paragraph', text });
    }
    return blocks;
}

export function findHeadingBlock(blocks, heading) {
    if (!heading) return null;
    const target = docSlugify(heading);
    return (blocks ?? []).find(block => block.type === 'heading' && block.anchor === target) ?? null;
}
