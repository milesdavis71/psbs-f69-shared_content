// Project-local integration for Front Matter's Data form. The dashboard talks
// to the VS Code extension through Front Matter's own message bridge. Command
// links cannot be used: VS Code ignores synthetic clicks (isTrusted is false),
// so a clicked command link navigates the webview and blanks the dashboard.
let entries = null
let entriesFile = null
let busy = false
let extensionBridge = null

let sorting = false

// A new entry has no content id until the save assigns one. It always belongs
// at the top; every other entry keeps the file's order, so a manual drag & drop
// in the Data list is respected and never re-sorted automatically.
function isPending(entry) {
    return !(typeof entry?.content === 'string' && entry.content.trim())
}

function pendingFirst(list) {
    const pending = list.filter(isPending)
    if (pending.length === 0) return [...list]
    return [...pending, ...list.filter(entry => !isPending(entry))]
}

function sameOrder(left, right) {
    return left.length === right.length && left.every((entry, index) => entry === right[index])
}

window.addEventListener('message', event => {
    if (event.data?.command !== 'dataFileEntries') return
    // 10.14 wraps the list in { file, entries }; older versions send an array.
    const payload = event.data.payload
    const list = Array.isArray(payload) ? payload : payload?.entries
    if (!Array.isArray(list)) return
    if (!Array.isArray(payload) && !/(?:^|[/\\])news-\d{4}-\d{2}\.yml$/.test(payload.file || '')) return
    entriesFile = Array.isArray(payload) ? null : payload.file
    entries = structuredClone(list)
    refreshContentField()
    const ordered = pendingFirst(list)
    if (sorting || sameOrder(list, ordered)) return
    // Reordering shifts the selected index, so skip it while an entry is edited.
    const content = document.querySelector('form input[name="content"]')
    if (content && content.value.trim()) return
    // Re-dispatch so the dashboard re-renders the list with the new entry first.
    sorting = true
    window.dispatchEvent(new MessageEvent('message', {
        data: { command: 'dataFileEntries', payload: entriesPayload(ordered) },
    }))
    sorting = false
})

function entriesPayload(list) {
    return entriesFile ? { file: entriesFile, entries: list } : list
}

function postToExtension(message) {
    // VS Code shadows window.parent with window. In Chromium, the native
    // accessor is an OWN property of Window, not on Window.prototype. Obtain
    // an untouched accessor from a temporary blank frame and call it on this
    // window to reach the existing shell bridge. Do not acquire a second API.
    if (!extensionBridge && typeof window.__vscode_post_message__ === 'function') {
        extensionBridge = window.__vscode_post_message__.bind(window)
    }
    if (!extensionBridge) {
        const probe = document.createElement('iframe')
        probe.hidden = true
        try {
            document.documentElement.appendChild(probe)
            const parentGetter = Object.getOwnPropertyDescriptor(probe.contentWindow, 'parent')?.get
            const shell = parentGetter?.call(window)
            if (typeof shell?.__vscode_post_message__ === 'function') {
                extensionBridge = shell.__vscode_post_message__.bind(shell)
            }
        } finally {
            probe.remove()
        }
    }
    if (!extensionBridge) {
        throw new Error('A dashboard üzenethídja nem érhető el. Futtasd a Developer: Reload Window parancsot, majd nyisd meg újra az adatforrást.')
    }
    extensionBridge('onmessage', { message })
}

// Front Matter executes dashboard `runCommand` messages as VS Code commands
// (BaseListener), so the save runs in the extension host.
function runCommand(command, args) {
    postToExtension({ command: 'runCommand', payload: { command, args } })
}

function status(form, message, error = false, saved) {
    let output = form.parentElement.querySelector('[data-news-status]')
    if (!output) {
        output = document.createElement('p')
        output.dataset.newsStatus = ''
        output.setAttribute('role', 'status')
        form.after(output)
    }
    output.style.color = error ? 'var(--vscode-errorForeground)' : 'var(--vscode-foreground)'
    output.textContent = message
    if (saved) {
        const link = document.createElement('a')
        link.href = '#'
        link.textContent = ' Hír szövegének megnyitása'
        link.style.color = 'var(--vscode-textLink-foreground)'
        link.addEventListener('click', event => {
            event.preventDefault()
            try {
                runCommand('psbs.news.openText', saved)
            } catch (openError) {
                status(form, openError.message, true)
            }
        })
        output.appendChild(link)
    }
}

async function responseFor(requestId) {
    const url = new URL(`../runtime/news-${requestId}.json`, import.meta.url)
    for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 250))
        try {
            url.search = `t=${Date.now()}`
            const response = await fetch(url, { cache: 'no-store' })
            if (response.ok) return await response.json()
        } catch { /* The command may still be preparing the response. */ }
    }
    throw new Error('Nem érkezett mentési visszajelzés. Nyisd meg újra az adatforrást, és ellenőrizd, létrejött-e a hír. Ha nem, futtasd a Developer: Reload Window parancsot.')
}

function resolveNewsSource(form) {
    const marked = form.querySelector('[data-news-source]')
    if (marked?.dataset.newsSource) return marked.dataset.newsSource
    // Fallback: the dynamic config carries the source id in the placeholder,
    // which reaches the DOM on every uniforms build.
    const content = form.querySelector('input[name="content"], textarea[name="content"]')
    const fallback = content?.placeholder?.match(/news-\d{4}-\d{2}/)
    return fallback ? fallback[0] : null
}

// Front Matter's list rows expose selectedIndex-currentIndex. The selected
// index distinguishes Add from Update independently of the editable content ID.
function selectedIndex(form) {
    const row = form.closest('section')?.querySelector('li.sortable_item[data-test]')
    return row?.getAttribute('data-test')?.match(/^(null|\d+)-\d+$/)?.[1]
}

function baselineFor(form) {
    const index = selectedIndex(form)
    if (index === 'null' || (Array.isArray(entries) && entries.length === 0)) return null
    const baseline = index === undefined ? null : entries?.[Number(index)]
    if (!baseline) throw new Error('A hír eredeti adatai nem egyértelműek. Zárd be és válaszd ki újra az adatforrást.')
    return isPending(baseline) ? null : baseline
}

const imageSearches = new WeakMap()
const textEditors = new WeakMap()

async function textCommand(args) {
    const requestId = crypto.randomUUID()
    runCommand('psbs.news.save', { ...args, requestId })
    const result = await responseFor(requestId)
    if (!result.ok) throw new Error(result.message)
    return result
}

// Rebuild only text formatting: no scripts, embedded resources, styles or links
// can execute inside the dashboard. This also works with its frame-src policy.
function renderTextPreview(target, html) {
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    const allowed = new Set('P BR HR H1 H2 H3 H4 H5 H6 STRONG B EM I S DEL UL OL LI BLOCKQUOTE PRE CODE TABLE THEAD TBODY TR TH TD A'.split(' '))
    const copy = (node, parent) => {
        if (node.nodeType === 3) { parent.append(document.createTextNode(node.textContent)); return }
        if (node.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|IMG|SVG|MATH|LINK|META)$/.test(node.tagName)) return
        const element = document.createElement(allowed.has(node.tagName) ? node.tagName.toLowerCase() : 'span')
        for (const child of node.childNodes) copy(child, element)
        parent.append(element)
    }
    target.textContent = ''
    for (const child of parsed.body.childNodes) copy(child, target)
}

function refreshTextEditor(form) {
    let baseline
    try { baseline = baselineFor(form) } catch { return }
    const sourceId = resolveNewsSource(form)
    if (entriesFile && !entriesFile.replace(/\\/g, '/').endsWith(`/${sourceId}.yml`)) return
    const key = `${sourceId}/${baseline?.content || 'new'}`
    let editor = textEditors.get(form)
    if (editor?.key === key) return
    editor?.wrapper.remove()
    const wrapper = document.createElement('fieldset')
    wrapper.dataset.newsEditor = ''
    wrapper.style.cssText = 'margin:16px 0;padding:12px;border:1px solid var(--vscode-panel-border)'
    const legend = document.createElement('legend')
    legend.textContent = 'Hír szövege'
    const toolbar = document.createElement('div')
    toolbar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px'
    const textarea = document.createElement('textarea')
    textarea.setAttribute('aria-label', 'Hír szövege (Markdown)')
    textarea.rows = 14
    textarea.style.cssText = 'width:100%;resize:vertical;font-family:monospace'
    const hint = document.createElement('p')
    hint.setAttribute('role', 'status')
    const preview = document.createElement('div')
    preview.dataset.newsPreview = ''
    preview.setAttribute('aria-label', 'Hírszöveg előnézete')
    preview.setAttribute('role', 'region')
    preview.style.cssText = 'max-height:400px;overflow:auto;padding:12px;border:1px solid var(--vscode-panel-border);overflow-wrap:anywhere'
    preview.hidden = true
    editor = { key, wrapper, textarea, baselineText: undefined, ready: !baseline }
    textEditors.set(form, editor)
    const button = (label, action) => {
        const node = document.createElement('button')
        node.type = 'button'
        node.textContent = label
        node.addEventListener('click', action)
        toolbar.append(node)
    }
    for (const [label, before, after, sample] of [
        ['Címsor', '### ', '', 'Címsor'], ['Félkövér', '**', '**', 'szöveg'],
        ['Dőlt', '*', '*', 'szöveg'], ['Lista', '- ', '', 'listaelem'],
        ['Hivatkozás', '[', '](https://)', 'hivatkozás szövege'],
    ]) button(label, () => {
        if (textarea.disabled) return
        const start = textarea.selectionStart, end = textarea.selectionEnd
        let selection = textarea.value.slice(start, end) || sample
        let prefix = before
        if (label === 'Címsor' || label === 'Lista') {
            if (start > 0 && textarea.value[start - 1] !== '\n') prefix = '\n' + prefix
            if (label === 'Lista') selection = selection.replace(/\n/g, '\n- ')
        }
        textarea.setRangeText(prefix + selection + after, start, end, 'select')
        textarea.dispatchEvent(new Event('input'))
        textarea.focus()
    })
    button('Előnézet', async () => {
        if (!editor.ready) return
        hint.textContent = 'Előnézet készítése…'
        try {
            const result = await textCommand({ sourceId, operation: 'preview', text: textarea.value })
            if (textEditors.get(form) !== editor) return
            renderTextPreview(preview, result.html)
            preview.hidden = false
            hint.textContent = 'Szövegelőnézet; a webhely sablonjai és stílusai itt nem jelennek meg.'
        } catch (error) { hint.textContent = error.message }
    })
    textarea.addEventListener('input', () => { preview.hidden = true })
    wrapper.append(legend, toolbar, textarea, hint, preview)
    form.append(wrapper)
    if (baseline) {
        textarea.disabled = true
        hint.textContent = 'Hírszöveg betöltése…'
        const load = async () => {
            try {
                const result = await textCommand({ sourceId, id: baseline.content, operation: 'readText' })
                if (textEditors.get(form) !== editor) return
                if (typeof result.text !== 'string') throw new Error('A hírszöveg nem tölthető be.')
                textarea.value = result.text
                editor.baselineText = result.text
                editor.ready = true
                textarea.disabled = false
                hint.textContent = 'A szöveget az Add / Update gomb menti a hír többi adatával együtt.'
            } catch (error) { hint.textContent = error.message }
        }
        button('Szöveg újratöltése', load)
        load()
    } else hint.textContent = 'Markdown formázás. Az Add gomb a szöveget is menti.'
}

function searchText(value) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('hu').trim()
}

function refreshImageSearch(form) {
    const select = form.querySelector('select[name="img"]')
    if (!select) return
    let search = imageSearches.get(select)
    if (!search) {
        const wrapper = document.createElement('div')
        wrapper.className = 'news-image-search'
        const label = document.createElement('label')
        label.textContent = 'Hírkép keresése'
        const input = document.createElement('input')
        input.type = 'search'
        input.placeholder = 'Keresés fájlnévre…'
        input.autocomplete = 'off'
        // No name: this is a filter, never part of the saved news model.
        label.appendChild(input)
        const hint = document.createElement('small')
        hint.setAttribute('role', 'status')
        hint.style.color = '#ffffff'
        wrapper.append(label, hint)
        select.before(wrapper)
        const filter = () => {
            const query = searchText(input.value)
            let matches = 0
            for (const option of select.options) {
                const matchesQuery = searchText(option.textContent).includes(query)
                if (option.value && option.value !== 'nincs' && matchesQuery) matches++
                // Keep the current value in the native select so filtering can
                // never silently change either FormData or Uniforms' model.
                option.hidden = Boolean(query) && !matchesQuery &&
                    !option.selected && option.value !== 'nincs' && option.value !== ''
            }
            const message = query
                ? (matches ? `${matches} találat. A kiválasztott kép és a „nincs” is elérhető.` : 'Nincs találat. A kiválasztott kép és a „nincs” továbbra is elérhető.')
                : ''
            if (hint.textContent !== message) hint.textContent = message
        }
        input.addEventListener('input', filter)
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') event.preventDefault()
            if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                input.value = ''
                filter()
            }
        })
        select.addEventListener('change', filter)
        form.addEventListener('reset', () => {
            input.value = ''
            filter()
        })
        search = { wrapper, filter }
        imageSearches.set(select, search)
    }
    if (search.wrapper.nextElementSibling !== select) select.before(search.wrapper)
    search.filter()
}

// Decorate the existing label without changing React's text or the saved title.
function refreshNewsLabels(form) {
    if (!entries) return
    const source = resolveNewsSource(form)
    if (entriesFile && !entriesFile.replace(/\\/g, '/').endsWith(`/${source}.yml`)) return
    const section = form.closest('section')
    if (!section) return
    for (const row of section.querySelectorAll('li.sortable_item[data-test]')) {
        const index = row.getAttribute('data-test').match(/^(?:null|\d+)-(\d+)$/)?.[1]
        const entry = index === undefined ? null : entries[Number(index)]
        const label = Array.from(row.querySelectorAll('span')).find(node =>
            !node.children.length && node.textContent === entry?.title
        )
        for (const old of row.querySelectorAll('[data-news-site-prefix]')) {
            if (old !== label) old.removeAttribute('data-news-site-prefix')
        }
        if (!label) continue
        const prefix = ['common', 'ps', 'bs'].includes(entry.site) ? `${entry.site} – ` : ''
        if (label.getAttribute('data-news-site-prefix') !== prefix) {
            label.setAttribute('data-news-site-prefix', prefix)
        }
    }
}

const newsLabelStyle = document.createElement('style')
newsLabelStyle.textContent = `
[data-news-site-prefix]::before { content: attr(data-news-site-prefix); }
[data-news-preview] p, [data-news-preview] ul, [data-news-preview] ol { margin: .7em 0; }
[data-news-preview] ul { list-style: disc; padding-left: 1.5em; }
[data-news-preview] ol { list-style: decimal; padding-left: 1.5em; }
[data-news-preview] h1, [data-news-preview] h2, [data-news-preview] h3,
[data-news-preview] h4, [data-news-preview] h5, [data-news-preview] h6 { font-weight: bold; margin: .8em 0; }
[data-news-preview] h1 { font-size: 2em; } [data-news-preview] h2 { font-size: 1.5em; }
[data-news-preview] h3 { font-size: 1.25em; }
[data-news-preview] table { border-collapse: collapse; }
[data-news-preview] td, [data-news-preview] th { border: 1px solid; padding: 6px; }
[data-news-preview] blockquote { border-left: 3px solid; padding-left: 12px; }
[data-news-preview] a { color: var(--vscode-textLink-foreground); text-decoration: underline; }
[data-news-editor] textarea { color: var(--vscode-input-foreground); background: var(--vscode-input-background); }
`
document.head.appendChild(newsLabelStyle)

function refreshContentField() {
    for (const form of document.querySelectorAll('form')) {
        if (!resolveNewsSource(form)) continue
        const input = form.querySelector('input[name="content"]')
        // Also clear a readOnly flag left by a previously loaded schema.
        if (input?.readOnly) input.readOnly = false
        refreshImageSearch(form)
        refreshNewsLabels(form)
        refreshTextEditor(form)
    }
}

new MutationObserver(refreshContentField).observe(document, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ['readonly', 'data-test'],
})
refreshContentField()

document.addEventListener('submit', async event => {
    const form = event.target
    if (!(form instanceof HTMLFormElement)) return
    const sourceId = resolveNewsSource(form)
    if (!sourceId) return
    if (busy) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
    }
    const model = Object.fromEntries(new FormData(form))
    let baseline
    try {
        baseline = baselineFor(form)
    } catch (error) {
        event.preventDefault()
        event.stopImmediatePropagation()
        status(form, error.message, true)
        return
    }
    const requestId = crypto.randomUUID()
    const request = { requestId, sourceId, model, baseline }
    const editor = textEditors.get(form)
    if (editor?.ready) {
        request.text = editor.textarea.value
        request.baselineText = editor.baselineText
    }
    // Fast path: hand the save to the extension through Front Matter's bridge.
    let sent = false
    try {
        runCommand('psbs.news.save', request)
        sent = true
    } catch { /* No bridge: the dashboard saves the entry instead (fallback). */ }
    if (!sent) {
        if (editor?.ready && (baseline ? editor.textarea.value !== editor.baselineText : editor.textarea.value !== '')) {
            event.preventDefault()
            event.stopImmediatePropagation()
            status(form, 'A szöveg közös mentéséhez futtasd a Developer: Reload Window parancsot. A beírt szöveget előtte másold ki.', true)
            return
        }
        // The watcher only finalizes empty IDs. A manual ID must go through
        // saveNews for collision checks and creation of its matching text block.
        if ((!baseline && model.content?.trim()) || (baseline && model.content !== baseline.content)) {
            event.preventDefault()
            event.stopImmediatePropagation()
            status(form, 'A kézi azonosító mentéséhez futtasd a Developer: Reload Window parancsot, majd nyisd meg újra az adatforrást.', true)
            return
        }
        // The dashboard saves the entry itself (appended, without an id). The
        // extension's file watcher assigns the id, moves it to the top and
        // creates the text block; the confirmation is a VS Code notification.
        status(form, 'A hír mentése folyamatban. A visszajelzés VS Code-értesítésben jelenik meg.', false)
        return
    }
    // Capture before React submits the whole (potentially stale) data array.
    event.preventDefault()
    event.stopImmediatePropagation()
    busy = true
    const section = form.closest('section') || form
    section.inert = true
    status(form, 'Hír mentése és azonosító ellenőrzése…')
    try {
        const result = await responseFor(requestId)
        if (!result.ok) throw new Error(result.message)
        if (editor?.ready && request.text !== undefined) {
            // Read back the saved line endings before another Update.
            editor.key = ''
        }
        if (form.isConnected) {
            window.dispatchEvent(new MessageEvent('message', {
                data: { command: 'dataFileEntries', payload: entriesPayload(result.entries) },
            }))
            // Uniforms remounts the form when it resets after receiving entries.
            await new Promise(resolve => setTimeout(resolve, 0))
            const currentForm = document.querySelector('[data-news-source]')?.closest('form')
                || document.querySelector('form:has(input[name="content"])')
            const currentSource = currentForm ? resolveNewsSource(currentForm) : null
            if (currentForm && currentSource === sourceId) {
                status(currentForm, `Mentve: ${result.id}.${result.created ? ' A szövegblokk elkészült.' : ''}`, false, { sourceId, id: result.id })
            }
        }
    } catch (error) {
        if (form.isConnected) status(form, error.message, true)
    } finally {
        section.inert = false
        busy = false
    }
}, true)
