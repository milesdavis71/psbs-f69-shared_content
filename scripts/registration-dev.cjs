const { spawn } = require('node:child_process')
const http = require('node:http')
const net = require('node:net')
const fs = require('node:fs')
const path = require('node:path')
const yaml = require('js-yaml')

const FORM_PAGES = {
    mese: 'hetedhet_orszagon_tul_regisztracio',
    proza: 'szep_beszed_regisztracio',
    mese_nyilatkozat: 'hetedhet_orszagon_tul_mese_es_nyilatkozat_feltoltes',
    proza_nyilatkozat: 'szep_beszed_nyilatkozat_feltoltes',
}

function enabledForms(pagesDir = 'src/pages/ps/versenyek') {
    return Object.entries(FORM_PAGES).filter(([, page]) => {
        const file = path.join(pagesDir, `${page}.html`)
        if (!fs.existsSync(file)) return false
        const match = fs.readFileSync(file, 'utf8').match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/)
        return match && yaml.load(match[1])?.helyi_urlapteszt === true
    }).map(([key]) => key)
}

async function start(school, dist, options = {}) {
    let port
    let child
    let available = false
    const enabled = new Set(school === 'ps' ? (options.enabledForms || enabledForms()) : [])
    if (enabled.size > 0) {
        const probe = net.createServer()
        await new Promise((resolve, reject) => {
            probe.once('error', reject)
            probe.listen(0, '127.0.0.1', resolve)
        })
        port = probe.address().port
        await new Promise(resolve => probe.close(resolve))
        const data = path.resolve(options.dataDir || '.cache/registration-dev')
        fs.mkdirSync(data, { recursive: true })
        // The source configuration stays out of dist, so the development server
        // points the PHP handlers at the source copy explicitly.
        const configFile = path.resolve(options.configFile || 'src/assets/php/storage-config.local.php')
        child = spawn(process.env.PHP_BINARY || 'php', ['-S', `127.0.0.1:${port}`, '-t', path.resolve(dist)], {
            windowsHide: true,
            env: {
                ...process.env,
                REGISTRATION_DEV: '1',
                REGISTRATION_DATA_DIR: data,
                REGISTRATION_CONFIG_FILE: configFile,
            },
            stdio: ['ignore', 'ignore', 'pipe'],
        })
        available = await new Promise(resolve => {
            const timeout = setTimeout(() => { child.kill(); resolve(false) }, 5000)
            const finish = value => { clearTimeout(timeout); resolve(value) }
            child.once('error', () => finish(false))
            child.once('exit', () => { available = false; finish(false) })
            child.stderr.on('data', chunk => {
                if (chunk.toString().includes('Development Server')) finish(true)
            })
        })
        process.once('exit', () => child.kill())
        for (const signal of ['SIGINT', 'SIGTERM']) {
            process.once(signal, () => { child.kill(); process.exit(0) })
        }
        if (available) console.log('PHP test mode: .cache/registration-dev; email disabled.')
        else console.warn('PHP unavailable: install PHP or set PHP_BINARY. Form submissions will return 503.')
    }
    function registrationMiddleware(req, res, next) {
        let pathname
        try { pathname = path.posix.normalize(decodeURIComponent(req.url.split('?')[0]).replace(/\\/g, '/')) } catch { res.writeHead(400); res.end(); return }
        // Never let BrowserSync serve PHP source or registration data as static files.
        if (!pathname.toLowerCase().startsWith('/assets/php/')) return next()
        if (school !== 'ps' || !/^\/assets\/php\/(mese|proza|mail|upload)\.php$/.test(pathname)) {
            res.writeHead(404); res.end(); return
        }
        const endpoint = path.basename(pathname, '.php')
        const form = endpoint === 'upload'
            ? new URL(req.url, 'http://localhost').searchParams.get('urlap')
            : endpoint === 'mail' ? 'mese' : endpoint
        const allowed = endpoint === 'upload'
            ? ['mese_nyilatkozat', 'proza_nyilatkozat'].includes(form) && enabled.has(form)
            : enabled.has(form)
        if (!allowed) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
            res.end('Ezen az oldalon a helyi tesztelés ki van kapcsolva. Állítsd a frontmatter helyi_urlapteszt értékét true-ra, majd indítsd újra az npm run ps parancsot.')
            return
        }
        if (!available) {
            res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
            res.end('A helyi beküldéshez PHP szükséges. Telepítsd, vagy állítsd be a PHP_BINARY környezeti változót, majd indítsd újra az npm run ps parancsot.')
            return
        }
        const upstream = http.request({ hostname: '127.0.0.1', port, path: req.url, method: req.method, headers: req.headers }, response => {
            res.writeHead(response.statusCode, response.headers)
            response.pipe(res)
        })
        upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
        req.on('aborted', () => upstream.destroy())
        req.pipe(upstream)
    }
    registrationMiddleware.close = () => { if (child) child.kill() }
    return registrationMiddleware
}

module.exports = { start, enabledForms }
