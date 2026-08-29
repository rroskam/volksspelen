#!/usr/bin/env node
/**
 * Bundles index.html + static/styles.css + static/version.js + static/i18n.js + static/timer.js
 * into a single portable "Tournament Timer.html" file.
 *
 * Usage: node build.js
 * Run this after editing index.html or any file under static/ to keep the
 * single-file bundle in sync. The pre-commit hook also runs this automatically.
 */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const indexPath = path.join(dir, 'index.html');
const outputPath = path.join(dir, 'Tournament Timer.html');

let html = fs.readFileSync(indexPath, 'utf8');

function readStatic(name) {
    return fs.readFileSync(path.join(dir, 'static', name), 'utf8').replace(/\n$/, '');
}

// Inline the stylesheet link. static/styles.css already carries the original 8-space indent.
html = html.replace(
    /\s*<link rel="stylesheet" href="static\/styles\.css">/,
    `\n    <style>\n${readStatic('styles.css')}\n    </style>`
);

// Inline the three script tags into a single <script> block, in include order.
// Each static/*.js file already carries the original 8-space indent.
const combinedJs = [readStatic('version.js'), readStatic('i18n.js')].join('\n')
    + '\n\n' + readStatic('timer.js');
const scriptTagsRegex = /(\s*<script src="static\/(?:version|i18n|timer)\.js"><\/script>){3}/;
html = html.replace(scriptTagsRegex, `\n\n    <script>\n${combinedJs}\n    </script>`);

fs.writeFileSync(outputPath, html.replace(/\n$/, ''));
console.log(`Built "${path.basename(outputPath)}" from index.html + static/*.`);
