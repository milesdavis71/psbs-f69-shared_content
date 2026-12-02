const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { File } = require('node:buffer')

test('Uploader reports per-file errors, restores controls and skips already saved files', async () => {
    const nodes = new Map()
    function element() { return { textContent: '', children: [], files: [], addEventListener(event, fn) { this[event] = fn }, appendChild(child) { this.children.push(child) } } }
    const document = { getElementById(id) { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id) }, createElement: element }
    let sent = 0
    const responses = [
        [201, JSON.stringify({ ok: true, message: 'Saved: test-id' })],
        [500, '<html>Server error</html>'],
        [422, JSON.stringify({ ok: false, message: 'FILE_TYPE' })],
    ]
    class XHR {
        constructor() { this.upload = {} }
        open() {}
        setRequestHeader() {}
        send() {
            sent++
            const response = responses.shift()
            this.status = response[0]; this.responseText = response[1]
            queueMicrotask(() => this.onload())
        }
    }
    const html = fs.readFileSync('src/partials/registration-upload.html', 'utf8')
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
        document, XMLHttpRequest: XHR, FormData, WeakSet,
        fetch: async () => ({ status: 200, text: async () => JSON.stringify({ ok: true, max_bytes: 1048576 }) }),
    })
    await new Promise(resolve => setImmediate(resolve))
    const input = nodes.get('fileupload'), button = nodes.get('upload-button')
    input.files = [new File(['test'], 'one.pdf'), new File(['test'], 'two.pdf')]
    await button.click()
    assert.match(nodes.get('upload-results').children[0].textContent, /Saved/)
    assert.match(nodes.get('upload-results').children[1].textContent, /HTTP 500/)
    assert.equal(button.disabled, false)
    assert.equal(input.disabled, false)
    await button.click()
    assert.equal(sent, 3) // Only the unsuccessful second file was retried.
    assert.match(nodes.get('upload-results').children[2].textContent, /FILE_TYPE/)
})
