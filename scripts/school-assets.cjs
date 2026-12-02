module.exports = function schoolAssets(assets, school) {
    const globs = [...assets, '!src/assets/php/**/*.csv', '!src/assets/php/uploads/**',
        '!src/assets/php/private/uploads/**', '!src/assets/php/private/mail-preview/**',
        '!src/assets/php/private/**/*.jsonl', '!src/assets/php/storage-config.local.php']
    if (school !== 'ps') globs.push('!src/assets/php/**', '!src/assets/versenyek/**', '!src/assets/pdf/ps/versenyek/**')
    return globs
}
