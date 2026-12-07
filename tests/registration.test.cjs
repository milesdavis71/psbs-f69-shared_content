const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const { start } = require('../scripts/registration-dev.cjs')

test('Frontmatter enables only boolean true; disabled mode needs no PHP or storage', async () => {
    const { enabledForms } = require('../scripts/registration-dev.cjs')
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'registration-flags-'))
    try {
        const page = path.join(root, 'hetedhet_orszagon_tul_regisztracio.html')
        for (const [value, expected] of [['false', []], ['"true"', []], ['true', ['mese']]]) {
            fs.writeFileSync(page, `---\nhelyi_urlapteszt: ${value}\n---\n`)
            assert.deepEqual(enabledForms(root), expected)
        }
        const dataDir = path.join(root, 'no-data')
        const middleware = await start('ps', 'does-not-exist', { enabledForms: [], dataDir })
        for (const url of ['/assets/php/mese.php', '/assets/php/proza.php', '/assets/php/upload.php?urlap=mese_nyilatkozat']) {
            let status
            middleware({ url }, { writeHead(code) { status = code }, end() {} }, () => assert.fail('Unexpected static fallback'))
            assert.equal(status, 403)
        }
        assert.equal(fs.existsSync(dataDir), false)
        middleware.close()
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('Build copies PHP only for Petofi and never copies registration data', async () => {
    const gulp = require('gulp')
    const schoolAssets = require('../scripts/school-assets.cjs')
    for (const school of ['ps', 'bs']) {
        const files = []
        await new Promise((resolve, reject) => {
            gulp.src(schoolAssets(['src/assets/php/**/*', 'src/assets/pdf/ps/versenyek/**/*'], school), { dot: true, read: false })
                .on('data', file => { if (!file.isDirectory()) files.push(file.basename) })
                .on('error', reject).on('end', resolve)
        })
        assert.equal(files.includes('mese.php'), school === 'ps')
        assert.equal(files.includes('proza.php'), school === 'ps')
        assert.equal(files.includes('.htaccess'), school === 'ps')
        assert.equal(files.some(file => file.endsWith('.csv')), false)
        assert.equal(files.filter(file => file.endsWith('.pdf')).length, school === 'ps' ? 4 : 0)
        if (school === 'bs') assert.deepEqual(files, [])
    }
})

test('Petofi PHP: validation, CSV persistence, local redirect and private files', async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'petofi-registration-'))
    const dist = path.join(root, 'dist')
    const dataDir = path.join(root, 'data')
    fs.mkdirSync(path.join(dist, 'assets'), { recursive: true })
    fs.cpSync(path.resolve('src/assets/php'), path.join(dist, 'assets/php'), { recursive: true })
    const middleware = await start('ps', dist, { dataDir, enabledForms: ['mese', 'proza', 'mese_nyilatkozat'] })
    const server = http.createServer((req, res) => middleware(req, res, () => { res.writeHead(404); res.end() }))
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(async () => {
        middleware.close()
        await new Promise(resolve => server.close(resolve))
        fs.rmSync(root, { recursive: true, force: true })
    })
    const url = `http://127.0.0.1:${server.address().port}/assets/php/`
    assert.equal((await fetch(url + 'mese.php')).status, 405)
    for (const resource of ['cimlista_mese.csv', 'registration-common.php', 'uploads/test.pdf']) {
        assert.equal((await fetch(url + resource)).status, 404)
    }
    assert.equal((await fetch(url + 'mese.php', { method: 'POST' })).status, 422)
    const fields = {
        vez_nev_tan: 'Teszt', ker_nev_tan: 'Elek', mese_cime: '=1+1; teszt',
        iskola_neve: 'Teszt iskola', osztaly: '2 osztály', korcsoport: '5-6. korcsoport',
        vez_nev_ped: 'Teszt', ker_nev_ped: 'Anna', vez_nev_kapcs: 'Teszt',
        ker_nev_kapcs: 'Anna', email: 'test@example.invalid', adatkezeles: '1',
    }
    for (const kind of ['mese', 'proza']) {
        const response = await fetch(url + kind + '.php', { method: 'POST', body: new URLSearchParams(fields), redirect: 'manual' })
        assert.equal(response.status, 303)
        assert.equal(response.headers.get('location'), '/versenyek/hetedhet_orszagon_tul_sikeres_regisztracio?teszt=1')
        const csv = fs.readFileSync(path.join(dataDir, `cimlista_${kind}.csv`), 'utf8')
        assert.match(csv, /"'=1\+1; teszt"/)
        assert.match(csv, /test@example.invalid/)
        assert.equal(fs.existsSync(path.join(dist, 'assets/php', `cimlista_${kind}.csv`)), false)
    }
    const badConsent = await fetch(url + 'mese.php', { method: 'POST', body: new URLSearchParams({ ...fields, adatkezeles: '' }) })
    assert.equal(badConsent.status, 422)
    const upload = new FormData()
    upload.append('file', new Blob(['<?php echo 123; ?>']), 'evil.php')
    assert.equal((await fetch(url + 'upload.php?urlap=mese_nyilatkozat', { method: 'POST', body: upload })).status, 422)
    assert.equal((await fetch(url + 'upload.php?urlap=proza_nyilatkozat', { method: 'POST' })).status, 403)
    const limits = await (await fetch(url + 'upload.php?urlap=mese_nyilatkozat')).json()
    assert.ok(limits.max_bytes > 0 && limits.max_bytes <= 10 * 1024 * 1024)
    const valid = new FormData()
    valid.append('file', new Blob(['%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF']), 'Teszt nyilatkozat.pdf')
    const stored = await fetch(url + 'upload.php?urlap=mese_nyilatkozat', { method: 'POST', body: valid })
    assert.equal(stored.status, 201)
    const result = await stored.json()
    assert.equal(result.ok, true)
    const metadata = JSON.parse(fs.readFileSync(path.join(dataDir, 'uploads', result.id + '.json'), 'utf8'))
    assert.equal(metadata.original_name, 'Teszt nyilatkozat.pdf')
    assert.equal(metadata.competition, 'mese_nyilatkozat')
    assert.ok(fs.existsSync(path.join(dataDir, 'uploads', result.id + '.pdf')))
    const storyUrl = url + 'upload.php?urlap=mese_nyilatkozat&tipus=mese'
    const storyLimits = await (await fetch(storyUrl)).json()
    assert.ok(storyLimits.max_bytes <= 2 * 1024 * 1024)
    assert.deepEqual(storyLimits.types, ['doc', 'docx', 'rtf', 'pdf'])
    for (const name of ['mese', 'mese.txt', 'mese.pdf.exe']) {
        const body = new FormData()
        body.append('file', new Blob(['%PDF-1.4\n%%EOF']), name)
        const response = await fetch(storyUrl, { method: 'POST', body })
        assert.equal(response.status, 422)
        assert.match((await response.json()).message, /DOC, DOCX, RTF vagy PDF/)
    }
    const storyBody = new FormData()
    storyBody.append('file', new Blob(['%PDF-1.4\n%%EOF']), 'mese.PDF')
    const storyResponse = await fetch(storyUrl, { method: 'POST', body: storyBody })
    assert.equal(storyResponse.status, 201)
    const storyResult = await storyResponse.json()
    assert.ok(fs.existsSync(path.join(dataDir, 'uploads/mese', storyResult.id + '.pdf')))
    const largeStory = new FormData()
    largeStory.append('file', new Blob(['%PDF-1.4\n', new Uint8Array(2 * 1024 * 1024)]), 'large.pdf')
    assert.equal((await fetch(storyUrl, { method: 'POST', body: largeStory })).status, 413)
    const previews = fs.readdirSync(path.join(dataDir, 'mail-preview'))
    // Per form: one mail to the organizer address and one confirmation to the
    // applicant, plus one mail for each additional organizer recipient.
    assert.equal(previews.length, 8)
    const preview = fs.readFileSync(path.join(dataDir, 'mail-preview', previews[0]), 'utf8')
    assert.match(preview, /From: .*|From:/)
    assert.match(preview, /admin@petofiszeged.hu/)
    assert.match(preview, /multipart\/alternative/)
    // The organizer constants must reach every recipient of both competitions.
    const previewRecipients = new Set(previews.map((file) => {
        const text = fs.readFileSync(path.join(dataDir, 'mail-preview', file), 'utf8')
        return (text.match(/^To: (.*)$/m) || [])[1]?.trim()
    }))
    assert.ok(previewRecipients.has('admin@petofiszeged.hu'))
    assert.ok(previewRecipients.has('madaraszviki@gmail.com'))
    assert.ok(previewRecipients.has('berkorita22@gmail.com'))
    assert.ok(previewRecipients.has('test@example.invalid'))
    const operations = fs.readFileSync(path.join(dataDir, 'operations.jsonl'), 'utf8')
        .trim().split('\n').map(line => JSON.parse(line)).map(entry => entry.event)
    // The uploader only gets a confirmation and an identifier; the stored file
    // and its .json metadata are the record. No developer diagnostics are logged.
    assert.equal(operations.includes('upload_saved'), false)
    assert.equal(operations.includes('saved_path'), false)
    assert.equal(operations.includes('directory_mode'), false)
    assert.equal(operations.includes('file_mode'), false)
    assert.equal(operations.includes(result.id), false)
    assert.match(result.message, /Sikeres feltöltés/)
    // The existing successful uploads must survive a later, deliberate write failure.
    const uploadDir = path.join(dataDir, 'uploads')
    fs.renameSync(uploadDir, uploadDir + '-saved')
    fs.writeFileSync(uploadDir, 'blocks directory creation')
    const retry = new FormData()
    retry.append('file', new Blob(['%PDF-1.4\n%%EOF']), 'test.pdf')
    const failed = await fetch(url + 'upload.php?urlap=mese_nyilatkozat', { method: 'POST', body: retry })
    assert.equal(failed.status, 503)
    assert.equal((await failed.json()).code, 'UPLOAD_DIRECTORY')
    const oversized = new FormData()
    oversized.append('file', new Blob(['%PDF-1.4\n', new Uint8Array(11 * 1024 * 1024)]), 'large.pdf')
    const rejected = await fetch(url + 'upload.php?urlap=mese_nyilatkozat', { method: 'POST', body: oversized })
    assert.equal(rejected.status, 413)
    assert.ok(['POST_LIMIT', 'PHP_FILE_LIMIT', 'SIZE'].includes((await rejected.json()).code))
})

test('Balint never exposes registration routes', async () => {
    const middleware = await start('bs', 'dist')
    let status
    middleware({ url: '/assets/php/mese.php' }, { writeHead(code) { status = code }, end() {} }, () => assert.fail('Exposed registration route'))
    assert.equal(status, 404)
})
