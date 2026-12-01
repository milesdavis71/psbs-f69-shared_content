import plugins from 'gulp-load-plugins'
import yargs from 'yargs'
import browser from 'browser-sync'
import gulp from 'gulp'
import panini from 'panini'
import mergeStream from 'merge-stream'
import rimraf from 'rimraf'
import sherpa from 'style-sherpa'
import yaml from 'js-yaml'
import fs from 'fs'
import path from 'path'
import webpackStream from 'webpack-stream'
import webpack2 from 'webpack'
import named from 'vinyl-named'
import autoprefixer from 'autoprefixer'
import imagemin from 'gulp-imagemin'

const sass = require('gulp-sass')(require('sass-embedded'))
const postcss = require('gulp-postcss')
const uncss = require('postcss-uncss')
var sourcemaps = require('gulp-sourcemaps')
var plumber = require('gulp-plumber')

const HTACCESS_RULES = `Options -MultiViews
RewriteEngine On

# Redirect direct .html requests to clean URLs.
RewriteCond %{THE_REQUEST} \\s/+(.+?)\\.html[\\s?] [NC]
RewriteRule ^ /%1 [R=301,L,NE]

# Serve extensionless page URLs from their generated .html files.
# Prefer a sibling HTML page over a same-named directory. Gallery grid pages
# intentionally share their route with the directory containing their albums.
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{DOCUMENT_ROOT}/$1.html -f
RewriteRule ^(.+?)/?$ $1.html [L]
`

// Load all Gulp plugins into one variable
const $ = plugins()

// Check for --production flag
const PRODUCTION = !!yargs.argv.production

// Load settings from settings.yml
function loadConfig() {
    const unsafe = require('js-yaml-js-types').all
    const schema = yaml.DEFAULT_SCHEMA.extend(unsafe)
    const ymlFile = fs.readFileSync('config.yml', 'utf8')
    return yaml.load(ymlFile, { schema })
}
const { PORT, UNCSS_OPTIONS, PATHS } = loadConfig()

console.log(UNCSS_OPTIONS)

// Az aktuális oldal frontmatteréből betöltjük a school értéket
function loadSchoolConfig() {
    const config = yargs.argv.school || 'iskola1' // alapértelmezett
    const yamlPath = `./src/data/${config}.yml`
    const file = fs.readFileSync(yamlPath, 'utf8')
    const data = yaml.load(file)

    const scssVars = Object.entries(data)
        .map(([key, val]) => `$${key}: ${val};`)
        .join('\n')
    fs.writeFileSync('./src/assets/scss/_dynamic-colors.scss', scssVars)
}

gulp.task('sass', gulp.series(sassBuild, verifyCss))

// Build the "dist" folder by running all of the below tasks
// UnCSS is disabled. Produce and verify the main stylesheet before copying assets.
gulp.task(
    'build',
    gulp.series(
        clean,
        sassBuild,
        verifyCss,
        syncGalleries,
        gulp.parallel(pagesSchool, javascript, images, copy, routing),
        styleGuide
    )
)

// Build the site, run the server, and watch for file changes
gulp.task('default', gulp.series('build', server, watchSchool))

// Delete the "dist" folder
// This happens every time a build starts
function clean(done) {
    rimraf(PATHS.dist, done)
}

// Copy files out of the assets folder
// This task skips over the "img", "js", and "scss" folders, which are parsed separately
function copy() {
    // Registration handlers belong exclusively to Petofi. Runtime data must
    // never be deployed from source (or overwrite existing registrations).
    const assets = require('./scripts/school-assets.cjs')(PATHS.assets, currentSchool)
    return mergeStream(
        gulp.src(assets, { dot: true }).pipe(gulp.dest(PATHS.dist + '/assets')),
        gulp.src('node_modules/pdfjs-dist/legacy/build/{pdf.min.js,pdf.worker.min.js}')
            .pipe(gulp.dest(PATHS.dist + '/assets/pdf-viewer')),
        gulp.src('node_modules/pdfjs-dist/{cmaps,standard_fonts}/**/*', { base: 'node_modules/pdfjs-dist' })
            .pipe(gulp.dest(PATHS.dist + '/assets/pdf-viewer'))
    )
}

function routing(done) {
    fs.mkdirSync(PATHS.dist, { recursive: true })
    fs.writeFileSync(path.join(PATHS.dist, '.htaccess'), HTACCESS_RULES)
    done()
}

// Copy page templates into finished HTML files
function pages() {
    return gulp
        .src('src/pages/**/*.{html,hbs,handlebars}')
        .pipe(
            panini({
                root: 'src/pages/',
                layouts: 'src/layouts/',
                partials: 'src/partials/',
                data: 'src/data/',
                helpers: 'src/helpers/',
            })
        )
        .pipe(gulp.dest(PATHS.dist))
}

// Load updated HTML templates and partials into Panini
function resetPages(done) {
    panini.refresh()
    done()
}

// Generate a style guide from the Markdown content and HTML template in styleguide/
function styleGuide(done) {
    sherpa(
        'src/styleguide/index.md',
        {
            output: PATHS.dist + '/styleguide.html',
            template: 'src/styleguide/template.html',
        },
        done
    )
}

// Compile Sass into CSS
// In production, the CSS is compressed
function sassBuild() {
    return compileStyles(false)
}

function sassWatch() {
    return compileStyles(true)
}

function verifyCss(done) {
    const file = path.join(PATHS.dist, 'assets/css/app.css')
    if (!fs.existsSync(file) || fs.statSync(file).size === 0) {
        done(new Error('CSS build failed: missing or empty ' + file))
        return
    }
    done()
}

function compileStyles(watching) {
    const postCssPlugins = [
        // Autoprefixer
        autoprefixer(),
        // UnCSS - Uncomment to remove unused styles in production
        // PRODUCTION && uncss(UNCSS_OPTIONS),
    ].filter(Boolean)

    return gulp
        .src('src/assets/scss/app.scss')
        .pipe(sourcemaps.init())
        .pipe(plumber({
            errorHandler: watching ? function (error) {
                console.error(error.message)
                this.emit('end')
            } : false,
        }))
        .pipe(
            sass({
                includePaths: PATHS.sass,
                quietDeps: true,
            })
        )
        .pipe(postcss(postCssPlugins))
        .pipe(sourcemaps.write('.'))
        .pipe(gulp.dest(PATHS.dist + '/assets/css'))
        .pipe(browser.reload({ stream: true }))
}

let webpackConfig = {
    mode: PRODUCTION ? 'production' : 'development',
    module: {
        rules: [
            {
                test: /\.js$/,
                use: {
                    loader: 'babel-loader',
                    options: {
                        presets: ['@babel/preset-env'],
                        compact: false,
                    },
                },
            },
        ],
    },
    devtool: !PRODUCTION && 'source-map',
}

// Combine JavaScript into one file
// In production, the file is minified
function javascript() {
    return gulp
        .src(PATHS.entries)
        .pipe(named())
        .pipe($.sourcemaps.init())
        .pipe(webpackStream(webpackConfig, webpack2))
        .pipe(
            $.if(
                PRODUCTION,
                $.terser().on('error', (e) => {
                    console.log(e)
                })
            )
        )
        .pipe($.if(!PRODUCTION, $.sourcemaps.write()))
        .pipe(gulp.dest(PATHS.dist + '/assets/js'))
}

// Copy images to the "dist" folder
// In production, the images are compressed
function images() {
    return gulp
        .src(currentSchool === 'ps'
            ? 'src/assets/img/**/*'
            : ['src/assets/img/**/*', '!src/assets/img/versenyek/**', '!src/assets/img/ps/versenyek/**', '!src/assets/img/ps/tanulók.jpg'])
        .pipe(
            $.if(
                PRODUCTION,
                imagemin([
                    imagemin.gifsicle({ interlaced: true }),
                    imagemin.mozjpeg({ quality: 85, progressive: true }),
                    imagemin.optipng({ optimizationLevel: 5 }),
                    imagemin.svgo({
                        plugins: [
                            { removeViewBox: true },
                            { cleanupIDs: false },
                        ],
                    }),
                ])
            )
        )
        .pipe(gulp.dest(PATHS.dist + '/assets/img'))
}

// Start a server with BrowserSync to preview the site in
async function server() {
    const registration = require('./scripts/registration-dev.cjs')
    const phpMiddleware = await registration.start(currentSchool, PATHS.dist)
    browser.init(
        {
            server: PATHS.dist,
            port: PORT,
            middleware: [phpMiddleware, cleanUrlMiddleware],
        },
        () => {}
    )
}

function cleanUrlMiddleware(req, res, next) {
    const [pathname, queryString] = req.url.split('?')
    const query = queryString ? `?${queryString}` : ''

    if (pathname.endsWith('.html')) {
        const cleanPath = pathname.replace(/\.html$/, '') || '/'
        res.writeHead(302, { Location: `${cleanPath}${query}` })
        res.end()
        return
    }

    if (pathname === '/' || path.extname(pathname)) {
        next()
        return
    }

    let decodedPath

    try {
        decodedPath = decodeURIComponent(pathname).replace(/^\/+/, '')
    } catch (error) {
        next()
        return
    }

    const distRoot = path.resolve(PATHS.dist)
    const htmlPath = path.resolve(distRoot, `${decodedPath}.html`)
    const isInsideDist =
        htmlPath === distRoot || htmlPath.startsWith(`${distRoot}${path.sep}`)

    if (isInsideDist && fs.existsSync(htmlPath)) {
        req.url = `${pathname}.html${query}`
    }

    next()
}

// Reload the browser with BrowserSync
function reload(done) {
    browser.reload()
    done()
}

// Watch for changes to static assets, pages, Sass, and JavaScript
function watch() {
    gulp.watch(PATHS.assets, copy)
    gulp.watch('src/pages/**/*.html',
        gulp.series(pages, reload)
    )
    gulp.watch('src/{layouts,partials}/**/*.html',
        gulp.series(resetPages, pages, reload)
    )
    gulp.watch('src/data/**/*.{js,json,yml}',
        gulp.series(resetPages, pages, reload)
    )
    gulp.watch('src/helpers/**/*.js',
        gulp.series(resetPages, pages, reload)
    )
    gulp.watch('src/content/**/*.md',
        gulp.series(resetPages, pages, reload)
    )
    gulp.watch('src/assets/scss/**/*.scss', sassWatch)
    gulp.watch('src/assets/js/**/*.js',
        gulp.series(javascript, reload)
    )
    gulp.watch('src/assets/img/**/*',
        gulp.series(images, reload)
    )
    gulp.watch('src/styleguide/**',
        gulp.series(styleGuide, reload)
    )
}
// ----- School-specific Handling -----

const SCHOOLS = ['ps', 'bs']
const SHARED_DIR = 'kozos'
let currentSchool = yargs.argv.school || 'ps'

function setSchool(school) {
    return (done) => {
        currentSchool = school
        console.log(`\n🔧 Building for: ${currentSchool}\n`)
        done()
    }
}

async function syncGalleries() {
    const { syncGalleryPages, withGalleryRetry } = require('./.frontmatter/lib/gallery-store.cjs')
    await withGalleryRetry(() => syncGalleryPages(
        process.cwd(),
        JSON.parse(fs.readFileSync('frontmatter.json', 'utf8'))
    ))
}

// This is the task for build pages of each school + kozos
function pagesSchool() {
    // 1) KOZOS: dist/kozos/...
    const sharedPages = gulp
        .src(
            `src/pages/${SHARED_DIR}/**/*.{html,hbs,handlebars}`,
            { base: 'src/pages' } // -> dist/kozos/...
        )
        .pipe(
            panini({
                root: 'src/pages/',
                layouts: 'src/layouts/',
                partials: 'src/partials/',
                data: 'src/data/',
                helpers: 'src/helpers/',
            })
        )

    // 2) AKTUÁLIS ISKOLA: tartalom közvetlenül a dist gyökérbe
    const schoolPages = gulp
        .src(
            `src/pages/${currentSchool}/**/*.{html,hbs,handlebars}`,
            { base: `src/pages/${currentSchool}` } // ps/2 mappa levágása
        )
        .pipe(
            panini({
                root: 'src/pages/',
                layouts: 'src/layouts/',
                partials: 'src/partials/',
                data: 'src/data/',
                helpers: 'src/helpers/',
            })
        )

    // A két stream összefésülése, majd kiírás a dist-be
    return mergeStream(sharedPages, schoolPages).pipe(gulp.dest(PATHS.dist))
}

// Override default `pages` task with the dynamic one
gulp.task('pages', gulp.series(syncGalleries, resetPages, pagesSchool))

// A failed edit must not terminate the development server's watcher.
async function rebuildSchool() {
    try {
        await syncGalleries()
        panini.refresh()
        await new Promise((resolve, reject) => {
            require('async-done')(pagesSchool, error => error ? reject(error) : resolve())
        })
        browser.reload()
    } catch (error) {
        console.error('Gallery/page rebuild failed:', error.message)
    }
}

// Update watch to reflect current school + kozos
function watchSchool() {
    gulp.watch(PATHS.assets, copy)

    // One queued watcher combines gallery page/data events and prevents
    // concurrent Panini builds when synchronization updates several files.
    gulp.watch([
        `src/pages/${currentSchool}/**/*.html`,
        `src/pages/${SHARED_DIR}/**/*.html`,
        'src/{layouts,partials}/**/*.html',
        'src/data/**/*.{js,json,yml}',
        'src/helpers/**/*.js',
        'src/content/**/*.md',
    ], { delay: 500, queue: true, awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 } }, rebuildSchool)

    gulp.watch('src/assets/scss/**/*.scss', sassWatch)
    gulp.watch('src/assets/js/**/*.js',
        gulp.series(javascript, reload)
    )
    gulp.watch('src/assets/img/**/*',
        gulp.series(images, reload)
    )
    gulp.watch('src/styleguide/**',
        gulp.series(styleGuide, reload)
    )
}

gulp.task('watch', watchSchool)
gulp.task('copy', copy)

// Register school-specific build tasks
SCHOOLS.forEach((school) => {
    gulp.task(
        `build:${school}`,
        gulp.series(
            setSchool(school),
            clean,
            sassBuild,
            verifyCss,
            syncGalleries,
            gulp.parallel(pagesSchool, javascript, images, copy, routing),
            styleGuide
        )
    )
    gulp.task(
        `start:${school}`,
        gulp.series(setSchool(school), `build:${school}`, server, watchSchool)
    )
})
