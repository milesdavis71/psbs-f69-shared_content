const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

test('Mailer failure is reported and logged without sending or exposing recipient addresses', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'registration-mail-'))
    try {
        fs.cpSync('src/assets/php', path.join(root, 'php'), { recursive: true })
        fs.writeFileSync(path.join(root, 'php/storage-config.local.php'), "<?php return ['mail' => ['transport' => 'invalid-test-transport']];")
        const runner = path.join(root, 'php/test.php')
        fs.writeFileSync(runner, "<?php require __DIR__ . '/registration-mailer.php'; echo registration_send_mail('test@example.invalid', 'Test', '<p>Test</p>') ? 'sent' : 'failed';")
        const data = path.join(root, 'data')
        const output = execFileSync(process.env.PHP_BINARY || 'php', [runner], {
            encoding: 'utf8', env: { ...process.env, REGISTRATION_DATA_DIR: data, REGISTRATION_DEV: '' },
        })
        assert.equal(output, 'failed')
        const log = fs.readFileSync(path.join(data, 'operations.jsonl'), 'utf8')
        assert.match(log, /mail_failed/)
        assert.match(log, /mail_transport/)
        assert.ok(!log.includes('test@example.invalid'))
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('Web-root storage requires explicit verification and protection file; override remains supported', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'registration-storage-'))
    try {
        const php = path.join(root, 'assets/php')
        fs.mkdirSync(php, { recursive: true })
        fs.copyFileSync('src/assets/php/registration-common.php', path.join(php, 'registration-common.php'))
        const runner = path.join(php, 'check.php')
        fs.writeFileSync(runner, "<?php register_shutdown_function(function () { echo '\\nSTATUS:' . http_response_code(); }); require __DIR__ . '/registration-common.php'; echo registration_data_dir();")
        const run = (dir = '') => execFileSync(process.env.PHP_BINARY || 'php', [runner], {
            encoding: 'utf8', env: { ...process.env, REGISTRATION_DATA_DIR: dir },
        })
        assert.match(run(), /STATUS:503/)
        fs.mkdirSync(path.join(php, 'private'))
        fs.writeFileSync(path.join(php, 'storage-config.local.php'), "<?php return ['web_storage_verified' => true];")
        assert.match(run(), /STATUS:503/)
        fs.copyFileSync('src/assets/php/private/.htaccess', path.join(php, 'private/.htaccess'))
        assert.ok(run().replaceAll('\\', '/').includes('/assets/php/private'))
        const override = path.join(root, 'test-data')
        assert.ok(run(override).includes(override))
        assert.ok(fs.existsSync(override))
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('The configuration file can be redirected so the source copy stays out of the build', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'registration-config-'))
    try {
        const php = path.join(root, 'assets/php')
        fs.mkdirSync(php, { recursive: true })
        fs.copyFileSync('src/assets/php/registration-common.php', path.join(php, 'registration-common.php'))
        const runner = path.join(php, 'config.php')
        fs.writeFileSync(runner, "<?php require __DIR__ . '/registration-common.php'; echo registration_config_file(); echo '|'; echo json_encode(registration_config());")
        const run = (configFile = '') => execFileSync(process.env.PHP_BINARY || 'php', [runner], {
            encoding: 'utf8', env: { ...process.env, REGISTRATION_CONFIG_FILE: configFile },
        })
        // Without a redirect the handlers use the file next to them on the server.
        assert.match(run(), /storage-config\.local\.php/)
        assert.match(run(), /\|\[\]/)
        // A redirect lets the development server use the source copy instead.
        const source = path.join(root, 'source-config.php')
        fs.writeFileSync(source, "<?php return ['web_storage_verified' => true, 'mail' => ['transport' => 'smtp']];")
        const redirected = run(source)
        assert.ok(redirected.startsWith(source), redirected)
        assert.match(redirected, /"web_storage_verified":true/)
        assert.match(redirected, /"transport":"smtp"/)
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
})
