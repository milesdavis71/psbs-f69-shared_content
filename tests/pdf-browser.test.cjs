const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const http = require('node:http')
const { spawn } = require('node:child_process')
const handlebars = require('handlebars')

const browser = process.env.PDF_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const partial = handlebars.compile(fs.readFileSync('src/partials/pdf-viewer.html', 'utf8'))
// UA checks exercise routing in Chromium, not the actual Samsung or Safari engines.
for (const profile of ['desktop', 'desktop fit width', 'iPhone Safari', 'missing URL']) {
    test(`PDF rendering: ${profile}`, { skip: !fs.existsSync(browser), timeout: 45000 }, async t => {
        const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-browser-'))
        let child, finish
        const result = new Promise(resolve => { finish = resolve })
        const server = http.createServer(async (req, res) => {
            if (req.url === '/result') {
                let body = ''
                for await (const chunk of req) body += chunk
                finish(JSON.parse(body)); res.end('ok'); return
            }
            if (req.url === '/') {
                res.setHeader('Content-Type', 'text/html; charset=utf-8')
                res.end(`<meta name="viewport" content="width=device-width,initial-scale=1">
                    <style>body{margin:0;width:375px}*{box-sizing:border-box}</style>
                    ${partial({ pdfUrl: profile === 'missing URL' ? '' : '/assets/pdf/common/bemutatkozas/hazirend-2026.pdf', fitWidth: profile === 'desktop fit width' })}
                    <script>
                    (async function () {
                        let stage = 'load'; const wait = async fn => { for(let i=0;i<600;i++){if(fn())return;await new Promise(r=>setTimeout(r,50))}throw Error('timeout: '+stage) };
                        try {
                            await wait(()=>window.PDFObject);
                            const root = document.querySelector('#pdfViewer');
                            if (${JSON.stringify(profile)} === 'missing URL') {
                                await wait(()=>document.querySelector('#errorContainer').style.display==='block');
                                if(root.querySelector('embed')) throw Error('unexpected embed');
                            } else if (${JSON.stringify(profile)} === 'iPhone Safari') {
                                await wait(()=>root.querySelector('a'));
                                if(!root.querySelector('a').href.endsWith('/assets/pdf/common/bemutatkozas/hazirend-2026.pdf')) throw Error('fallback URL');
                            } else {
                                await wait(()=>root.querySelector('embed'));
                                const embed = root.querySelector('embed');
                                if(embed.type!=='application/pdf') throw Error('embed type');
                                const expected = '/assets/pdf/common/bemutatkozas/hazirend-2026.pdf' + (${JSON.stringify(profile)} === 'desktop fit width' ? '#zoom=page-width' : '');
                                if(!embed.src.endsWith(expected)) throw Error('PDF URL or zoom');
                                if(root.getBoundingClientRect().height < 400) throw Error('viewer height');
                            }
                            fetch('/result',{method:'POST',body:JSON.stringify({ok:true})});
                        } catch(e) { fetch('/result',{method:'POST',body:JSON.stringify({error:e.message})}); }
                    })();</script>`)
                return
            }
            const file = path.join(process.cwd(), 'dist', decodeURIComponent(req.url))
            if (!file.startsWith(path.join(process.cwd(), 'dist') + path.sep) || !fs.existsSync(file)) { res.statusCode=404;res.end();return }
            res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'application/pdf')
            fs.createReadStream(file).pipe(res)
        })
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
        t.after(async () => {
            if(child && child.exitCode===null){child.kill();await new Promise(resolve=>child.once('close',resolve))}
            server.closeAllConnections()
            await new Promise(resolve=>server.close(resolve))
            assert.equal(path.dirname(temp), path.resolve(os.tmpdir()))
            fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:100})
        })
        child = spawn(browser,['--headless','--disable-gpu','--no-first-run',`--user-data-dir=${temp}`,
            ...(profile.startsWith('desktop')?[]:[`--user-agent=Mozilla/5.0 ${profile}`]),
            `http://127.0.0.1:${server.address().port}/`],{windowsHide:true,stdio:'ignore'})
        child.on('error',error=>finish({error:error.message}))
        assert.deepEqual(await result,{ok:true})
    })
}
