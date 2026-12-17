const fs = require('node:fs')
const path = require('node:path')
const { isDeepStrictEqual } = require('node:util')
const { randomUUID } = require('node:crypto')
const yaml = require('js-yaml')

function sourcePaths(root, config, sourceId) {
    const source = config['frontMatter.data.files']?.find(file => file.id === sourceId)
    if (!source || !/^news-\d{4}-\d{2}$/.test(sourceId)) {
        throw new Error('Ez a hírforrás nincs engedélyezve a Front Matter beállításaiban.')
    }
    const data = path.join(root, 'src/data', `${sourceId}.yml`)
    if (path.resolve(source.file.replace('[[workspace]]', root)) !== data) {
        throw new Error('A hírforrás fájlútvonala nem a tanévi hírlistára mutat.')
    }
    return {
        data,
        content: path.join(root, 'src/content', `common-news-content-${sourceId.slice(5)}.md`),
        runtime: path.join(root, '.frontmatter/runtime'),
    }
}

function nextNewsId(entries, markdown) {
    const ids = [
        ...entries.map(entry => entry.content),
        ...Array.from(markdown.matchAll(/\{\{#ifequal\s+hir\s+["'](news\d+)["']\s*\}\}/g), match => match[1]),
    ]
    let maximum = 0
    for (const id of ids) {
        const match = /^news(\d+)$/.exec(id || '')
        if (!match) continue
        const number = Number(match[1])
        if (!Number.isSafeInteger(number) || number >= Number.MAX_SAFE_INTEGER) {
            throw new Error('A hír sorszáma túl nagy az automatikus kiosztáshoz.')
        }
        maximum = Math.max(maximum, number)
    }
    return `news${String(maximum + 1).padStart(2, '0')}`
}

function validateModel(root, config, sourceId, model) {
    const fields = ['title', 'site', 'img', 'align', 'imgclass', 'contentclass']
    // The dashboard submits untouched select fields as empty values: the schema
    // defaults (ajv useDefaults) are only injected during its own validation,
    // which the intercepted save bypasses. Fall back to them here.
    const defaults =
        config['frontMatter.data.files']?.find(file => file.id === sourceId)
            ?.schema?.properties || {}
    const record = {}
    for (const field of fields) {
        const value =
            typeof model?.[field] === 'string' && model[field].trim()
                ? model[field].trim()
                : defaults[field]?.default
        if (typeof value !== 'string' || !value.trim()) {
            throw new Error(`A(z) ${field} mező kitöltése kötelező.`)
        }
        record[field] = value.trim()
    }
    record.placement = model?.placement?.trim() || 'Hírfolyam'
    if (!['Hírfolyam', 'Régebbi hírek'].includes(record.placement)) throw new Error('Érvénytelen hírhely.')
    if (!['ps', 'bs', 'common'].includes(record.site)) throw new Error('Érvénytelen iskola.')
    if (!['left', 'center', 'right'].includes(record.align)) throw new Error('Érvénytelen képigazítás.')
    const folder = config['frontMatter.content.publicFolder']
    const imageRoot = path.resolve(root, (typeof folder === 'string' ? folder : folder.path).replace('[[workspace]]', root))
    if (record.img !== 'nincs' && (
        /[/\\]/.test(record.img) ||
        !/\.(avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i.test(record.img) ||
        !fs.existsSync(path.join(imageRoot, record.img))
    )) throw new Error('A kiválasztott hírkép nem található. Frissítsd a képlistát.')
    return record
}

function atomicWrite(file, text) {
    const temporary = `${file}.${randomUUID()}.tmp`
    try {
        fs.writeFileSync(temporary, text, 'utf8')
        fs.renameSync(temporary, file)
    } finally {
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary)
    }
}

function textBlock(markdown, id) {
    const blocks = [...markdown.matchAll(/\{\{#ifequal\s+hir\s+["'](news\d+)["']\s*\}\}([\s\S]*?)\{\{\/ifequal\}\}/g)]
        .filter(match => match[1] === id)
    if (blocks.length !== 1 || /\{\{[#/]ifequal\b/.test(blocks[0][2])) {
        throw new Error('A hír szövegblokkja hiányzik vagy nem egyértelmű. Ellenőrizd a Markdown-fájlt.')
    }
    const block = blocks[0]
    return { text: block[2], start: block.index + block[0].indexOf('}}') + 2, end: block.index + block[0].lastIndexOf('{{/ifequal}}') }
}

function readNewsText(root, config, request) {
    const markdown = fs.readFileSync(sourcePaths(root, config, request.sourceId).content, 'utf8')
    return { text: textBlock(markdown, request.id).text }
}

function manualNewsId(value) {
    const id = typeof value === 'string' ? value.trim() : ''
    if (id && (!/^news\d+$/.test(id) ||
        !Number.isSafeInteger(Number(id.slice(4))) ||
        Number(id.slice(4)) >= Number.MAX_SAFE_INTEGER)) {
        throw new Error('Az azonosító news és egy érvényes sorszám legyen, például news42.')
    }
    return id
}

function assertIdAvailable(id, entries, markdown) {
    const blockIds = Array.from(markdown.matchAll(/\{\{#ifequal\s+hir\s+["'](news\d+)["']\s*\}\}/g), match => match[1])
    if (entries.some(entry => entry.content === id) || blockIds.includes(id)) {
        throw new Error(`A(z) ${id} azonosító már foglalt a hírlistában vagy a szövegfájlban. Válassz másikat.`)
    }
}

function acquireLock(lock) {
    try {
        const descriptor = fs.openSync(lock, 'wx')
        try {
            fs.writeFileSync(descriptor, JSON.stringify({ pid: process.pid }))
        } catch (error) {
            fs.closeSync(descriptor)
            fs.unlinkSync(lock)
            throw error
        }
        return descriptor
    } catch (error) {
        if (error.code !== 'EEXIST') throw error
        // Never remove another writer's lock automatically: two windows trying
        // to recover a crashed writer could otherwise delete a new live lock.
        throw new Error('Másik hírmentés van folyamatban. Próbáld újra néhány másodperc múlva.')
    }
}

// The lock covers the fresh read, allocation and both writes, including saves
// from another VS Code window. Markdown reserves an ID even after YAML deletion.
function saveNews(root, config, request, options = {}) {
    const files = sourcePaths(root, config, request.sourceId)
    fs.mkdirSync(files.runtime, { recursive: true })
    const lock = path.join(files.runtime, `${request.sourceId}.lock`)
    const descriptor = acquireLock(lock)
    try {
        options.assertClean?.([files.data, files.content])
        const oldData = fs.readFileSync(files.data, 'utf8')
        const oldContent = fs.readFileSync(files.content, 'utf8')
        const entries = yaml.load(oldData)
        if (!Array.isArray(entries)) throw new Error('A tanévi hírlista nem YAML-lista.')
        const record = validateModel(root, config, request.sourceId, request.model)
        if (request.text !== undefined) {
            if (typeof request.text !== 'string' || /\{\{[#/]ifequal\b/.test(request.text)) {
                throw new Error('A hírszöveg nem tartalmazhat ifequal blokkhatárokat.')
            }
            if (request.baseline && textBlock(oldContent, request.baseline.content).text !== request.baselineText) {
                throw new Error('A hír szövegét közben módosították. Nyisd meg újra a hírt a mentés előtt.')
            }
        }
        let content = oldContent
        let id
        if (request.baseline) {
            id = request.baseline.content
            const matches = entries.filter(entry => entry.content === id)
            if (matches.length !== 1 || !isDeepStrictEqual(matches[0], request.baseline)) {
                throw new Error('Ezt a hírt közben módosították. Nyisd meg újra az adatforrást a mentés előtt.')
            }
            const newId = manualNewsId(request.model.content)
            if (!newId) throw new Error('Meglévő hír azonosítója nem lehet üres.')
            if (newId !== id) {
                if (entries.some(entry => entry.content === newId)) {
                    throw new Error(`A(z) ${newId} azonosítót már másik hír használja.`)
                }
                const blockIds = Array.from(oldContent.matchAll(/\{\{#ifequal\s+hir\s+["'](news\d+)["']\s*\}\}/g), match => match[1])
                const originalCount = blockIds.filter(blockId => blockId === id).length
                const targetCount = blockIds.filter(blockId => blockId === newId).length
                // Repair a broken reference (e.g. YAML news14, text news13)
                // by linking to the single, unclaimed target block as-is.
                const reconnect = originalCount === 0 && targetCount === 1
                if (!reconnect) assertIdAvailable(newId, entries, oldContent)
                let blocks = 0
                content = oldContent.replace(/(\{\{#ifequal\s+hir\s+)(["'])(news\d+)\2(\s*\}\})/g,
                    (opening, prefix, quote, blockId, suffix) => {
                        if (blockId !== id) return opening
                        blocks++
                        return `${prefix}${quote}${newId}${quote}${suffix}`
                    })
                if (!reconnect && blocks !== 1) throw new Error('A hír szövegblokkja hiányzik vagy többször szerepel. Az azonosító nem írható át biztonságosan.')
                id = newId
                matches[0].content = id
            }
            Object.assign(matches[0], record)
        } else {
            const manualId = manualNewsId(request.model.content)
            id = manualId || nextNewsId(entries, oldContent)
            assertIdAvailable(id, entries, oldContent)
            entries.unshift({ ...record, content: id })
            const eol = oldContent.includes('\r\n') ? '\r\n' : '\n'
            content = oldContent + (oldContent.endsWith(eol) ? eol : eol + eol) +
                [`{{#ifequal hir "${id}"}}`, '', '<!-- Ide írd a hír szövegét. -->', '', '{{/ifequal}}', ''].join(eol)
        }
        if (request.text !== undefined) {
            const block = textBlock(content, id)
            const eol = oldContent.includes('\r\n') ? '\r\n' : '\n'
            const body = request.text === request.baselineText ? request.text
                : eol + request.text.replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '').replace(/\n/g, eol) + eol
            content = content.slice(0, block.start) + body + content.slice(block.end)
        }
        const data = yaml.dump(entries, { lineWidth: -1, noRefs: true })
        // Refuse to overwrite a file changed while preparing this operation.
        options.assertClean?.([files.data, files.content])
        if (fs.readFileSync(files.data, 'utf8') !== oldData || fs.readFileSync(files.content, 'utf8') !== oldContent) {
            throw new Error('A hírfájlok közben megváltoztak. Próbáld újra a mentést.')
        }
        const write = options.writeFile || atomicWrite
        // Reserve the ID first. Roll back that exact addition if the YAML write fails.
        if (content !== oldContent) write(files.content, content, 'utf8')
        try {
            write(files.data, data, 'utf8')
        } catch (error) {
            if (content !== oldContent && fs.readFileSync(files.content, 'utf8') === content) {
                atomicWrite(files.content, oldContent)
            }
            throw error
        }
        return { id, entries, created: !request.baseline }
    } finally {
        fs.closeSync(descriptor)
        fs.unlinkSync(lock)
    }
}

function isPending(entry) {
    return Boolean(entry) && (typeof entry.content !== 'string' || !entry.content.trim())
}

// Entries saved by the dashboard itself arrive with an empty content id. This
// finalizes them: it assigns the next newsNN, moves them to the top of the
// list (newest first) and appends the matching text blocks. Safe to repeat:
// entries that already have an id are left untouched.
function finalizePendingNews(root, config) {
    const sources = (config['frontMatter.data.files'] || [])
        .filter(file => /^news-\d{4}-\d{2}$/.test(file.id || ''))
    const created = []
    for (const source of sources) {
        const files = sourcePaths(root, config, source.id)
        if (!fs.existsSync(files.data) || !fs.existsSync(files.content)) continue
        let entries
        try {
            entries = yaml.load(fs.readFileSync(files.data, 'utf8'))
        } catch {
            continue
        }
        if (!Array.isArray(entries) || !entries.some(isPending)) continue
        fs.mkdirSync(files.runtime, { recursive: true })
        const lock = path.join(files.runtime, `${source.id}.lock`)
        const descriptor = acquireLock(lock)
        try {
            const oldData = fs.readFileSync(files.data, 'utf8')
            const oldContent = fs.readFileSync(files.content, 'utf8')
            const current = yaml.load(oldData)
            if (!Array.isArray(current)) continue
            const pending = current.filter(isPending)
            if (pending.length === 0) continue
            const eol = oldContent.includes('\r\n') ? '\r\n' : '\n'
            let markdown = oldContent
            for (const entry of pending) {
                const id = nextNewsId(current, markdown)
                entry.content = id
                markdown = markdown + (markdown.endsWith(eol) ? eol : eol + eol) +
                    [`{{#ifequal hir "${id}"}}`, '', '<!-- Ide írd a hír szövegét. -->', '', '{{/ifequal}}', ''].join(eol)
                created.push({ sourceId: source.id, id })
            }
            // The dashboard appends new entries: show the newest first.
            const rest = current.filter(entry => !pending.includes(entry))
            const ordered = [...pending.slice().reverse(), ...rest]
            atomicWrite(files.content, markdown)
            try {
                atomicWrite(files.data, yaml.dump(ordered, { lineWidth: -1, noRefs: true }))
            } catch (error) {
                atomicWrite(files.content, oldContent)
                throw error
            }
        } finally {
            fs.closeSync(descriptor)
            fs.unlinkSync(lock)
        }
    }
    return created
}

module.exports = { finalizePendingNews, nextNewsId, saveNews, sourcePaths, textBlock, readNewsText }
