module.exports = function schoolAssets(assets, school) {
    const globs = [...assets, '!src/assets/php/**/*.csv', '!src/assets/php/uploads/**']
    if (school !== 'ps') globs.push('!src/assets/php/**', '!src/assets/versenyek/**', '!src/assets/pdf/ps/versenyek/**')
    return globs
}
