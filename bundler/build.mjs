import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import cssnano from 'cssnano';
import { minify } from 'terser';

const BUNDLER = fileURLToPath(new URL('.', import.meta.url));
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = `${ROOT}public`;
const OUT_DIR = `${PUBLIC}/bundles`;

const components = {
  'current-date': `${ROOT}components/current-date-web-component`,
  'media-embed': `${ROOT}components/media-embed-web-component`,
};

// Built component files that are also served on their own, at these site paths.
const componentCopies = [
  [`${components['current-date']}/dist/currentDate.min.js`, `${PUBLIC}/script/currentDate.min.js`],
  [`${components['media-embed']}/dist/mediaEmbed/mediaEmbed.min.js`, `${PUBLIC}/script/mediaEmbed/mediaEmbed.min.js`],
  [`${components['media-embed']}/dist/mediaEmbed/mediaEmbed.min.css`, `${PUBLIC}/script/mediaEmbed/mediaEmbed.min.css`],
];

// Placeholder origin so site-relative paths can be resolved with the URL API.
const SITE = 'https://site.invalid';

// `url` is where the file is served from; relative url()s in CSS are resolved against it
// so they point at exactly the same resources as when the file was loaded on its own.
// `media` reproduces a <link media="..."> attribute by wrapping the file in @media.
// `isolate` runs a file in its own function scope so a top-level "use strict" in it applies
// to that file only, as it did when the file was loaded on its own.
const site = (sitePath, options = {}) => ({ file: `${PUBLIC}${sitePath}`, url: `${SITE}${sitePath}`, ...options });
const component = (name, distPath, sitePath, options = {}) =>
  ({ file: `${components[name]}/dist/${distPath}`, url: `${SITE}${sitePath}`, ...options });
const npm = (pkgPath, url, options = {}) => ({ file: `${BUNDLER}node_modules/${pkgPath}`, url, ...options });

const css = {
  projectLight: site('/script/project-light/stylesheets/full-stylesheet.css'),
  casebooks: site('/css/default/casebooks.css'),
  ident: site('/css/default/ident.css'),
  search: site('/css/default/search.css'),
  texts: site('/css/default/texts.css'),
  fontAwesome: site('/css/font-awesome/css/font-awesome.min.css'),
  jqueryUi: site('/script/jqueryui/jquery-ui.min.css'),
  multiselect: site('/css/jquery.multiselect.css'),
  prism: site('/css/default/prism.css'),
  superfish: site('/css/default/superfish.css'),
  cookieconsent: site('/script/cookieconsent2/cookieconsent.min.css'),
  slick: site('/script/slick/slick.css'),
  slickTheme: site('/script/slick/slick-theme.css'),
  mediaEmbed: component('media-embed', 'mediaEmbed/mediaEmbed.min.css', '/script/mediaEmbed/mediaEmbed.min.css'),
  dataTables: npm('datatables.net-dt/css/jquery.dataTables.css', 'https://cdn.datatables.net/1.10.16/css/jquery.dataTables.css'),
  dataTablesButtons: npm('datatables.net-buttons-dt/css/buttons.dataTables.css', 'https://cdn.datatables.net/buttons/1.5.1/css/buttons.dataTables.min.css'),
};

const js = {
  jquery: site('/script/jquery-latest.min.js'),
  jqueryUi: site('/script/jqueryui/jquery-ui.min.js'),
  superfish: site('/script/casebooks/superfish.js'),
  hoverIntent: site('/script/casebooks/hoverIntent.js'),
  currentDate: component('current-date', 'currentDate.min.js', '/script/currentDate.min.js', { isolate: true }),
  clipboard: site('/script/clipboard.min.js'),
  prism: site('/script/prism.js'),
  cookieconsent: site('/script/cookieconsent2/cookieconsent.min.js'),
  openSeadragon: site('/script/casebooks/openseadragon.js'),
  slick: site('/script/slick/slick.min.js'),
  multiselect: site('/script/jquery.multiselect.min.js'),
  modernizr: site('/script/project-light/javascripts/libs/modernizr.js'),
  custom: site('/script/project-light/javascripts/custom.js'),
  mediaEmbed: component('media-embed', 'mediaEmbed/mediaEmbed.min.js', '/script/mediaEmbed/mediaEmbed.min.js', { isolate: true }),
  vis: npm('vis-network/standalone/umd/vis-network.min.js', 'https://unpkg.com/vis-network@10.1.2/standalone/umd/vis-network.min.js', { isolate: true }),
  network: site('/script/casebooks/network.js'),
  dataTables: [
    npm('datatables.net/js/jquery.dataTables.js', 'https://cdn.datatables.net/1.10.16/js/jquery.dataTables.js'),
    npm('datatables.net-buttons/js/dataTables.buttons.min.js', 'https://cdn.datatables.net/buttons/1.5.1/js/dataTables.buttons.min.js'),
    npm('jszip/dist/jszip.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.1.3/jszip.min.js'),
    npm('datatables.net-buttons/js/buttons.html5.min.js', 'https://cdn.datatables.net/buttons/1.5.1/js/buttons.html5.min.js'),
    npm('datatables.net-buttons/js/buttons.colVis.min.js', 'https://cdn.datatables.net/buttons/1.5.1/js/buttons.colVis.min.js'),
    npm('datatables.net-plugins/sorting/natural.js', 'https://cdn.datatables.net/plug-ins/1.10.16/sorting/natural.js'),
  ],
};

// Files are listed in the order the pages originally loaded them.
const bundles = {
  // Manuscript pages (case, note, letter, text) and search.html.
  'common-mss.min.css': [css.projectLight, css.casebooks, css.ident, css.search, css.texts, css.fontAwesome,
    css.superfish, css.cookieconsent],
  'common-mss.min.js': [js.jquery, js.superfish, js.hoverIntent, js.currentDate, js.clipboard, js.cookieconsent,
    js.openSeadragon],
  // Site pages, including the search forms.
  'common-site.min.css': [css.projectLight, css.casebooks, css.ident, css.search, css.texts, css.fontAwesome,
    css.jqueryUi, css.multiselect, css.prism, css.superfish, css.cookieconsent, css.slick, css.slickTheme, css.mediaEmbed],
  'common-site.min.js': [js.jquery, js.superfish, js.hoverIntent, js.currentDate, js.clipboard, js.prism,
    js.cookieconsent, js.slick],
  // Identified entities.
  'entity.min.css': [css.projectLight, css.casebooks, css.ident, css.search, css.texts, css.fontAwesome,
    css.jqueryUi, css.multiselect, css.superfish, css.cookieconsent, css.dataTables, css.dataTablesButtons],
  'entity.min.js': [js.jquery, js.superfish, js.hoverIntent, js.currentDate, js.clipboard, js.cookieconsent,
    js.vis, js.network, ...js.dataTables],
  // search.html (it also uses common-mss.min.css).
  'search.min.js': [js.jquery, js.cookieconsent],
  // End of <body>: custom.js sizes columns once the page's own scripts have run.
  'footer.min.js': [js.modernizr, js.custom],
  'footer-site.min.js': [js.modernizr, js.custom, js.mediaEmbed],
  // The case-search form's multiselect, which is the only user of jQuery UI's JS.
  'searchform.min.js': [js.jqueryUi, js.multiselect],
};

function buildComponents() {
  for (const [name, dir] of Object.entries(components)) {
    if (!existsSync(`${dir}/package-lock.json`)) {
      throw new Error(`${name} has no package-lock.json, so its build cannot use pinned dependency versions`);
    }
    execFileSync('npm', ['ci'], { cwd: dir, stdio: 'inherit' });
    execFileSync('npm', ['run', 'build'], { cwd: dir, stdio: 'inherit' });
  }
}

const URL_PATTERN = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]*))\s*\)/g;
const NOT_RELATIVE = /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i;

const rebaseUrls = (base) => ({
  postcssPlugin: 'rebase-urls',
  Once(root) {
    root.walkDecls((decl) => {
      decl.value = decl.value.replace(URL_PATTERN, (match, dq, sq, bare) => {
        const ref = dq ?? sq ?? bare;
        if (!ref || NOT_RELATIVE.test(ref)) return match;
        const resolved = new URL(ref, base).href;
        return `url("${resolved.startsWith(SITE) ? resolved.slice(SITE.length) : resolved}")`;
      });
    });
  },
});

const stripSourceMaps = (code) => code.replace(/^\s*(?:\/\/|\/\*)# sourceMappingURL=.*$/gm, '');

async function buildCss(sources) {
  const parts = [];
  for (const { file, url, media } of sources) {
    // colormin rewrites rgba() as hsla(), which Chrome anti-aliases differently (visible on the menu arrows).
    const result = await postcss([rebaseUrls(url), cssnano({ preset: ['default', { colormin: false }] })])
      .process(await readFile(file, 'utf8'), { from: file });
    const css = stripSourceMaps(result.css).replace(/@charset\s+[^;]+;/gi, '');
    parts.push(media ? `@media ${media}{${css}}` : css);
  }
  const css = parts.join('\n');
  // @charset is only valid as the very first rule, so emit a single one for the whole bundle.
  return /[^\x00-\x7f]/.test(css) ? `@charset "UTF-8";\n${css}` : css;
}

async function buildJs(sources) {
  const parts = [];
  for (const { file, isolate } of sources) {
    let code = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
    if (!file.endsWith('.min.js')) {
      code = (await minify(code, { format: { ascii_only: true } })).code;
    }
    code = stripSourceMaps(code).trimEnd();
    parts.push(isolate ? `(function(){${code}\n}).call(this);` : code);
  }
  // The ';' stops ASI from joining the end of one file onto the start of the next.
  return parts.join('\n;\n') + '\n';
}

buildComponents();

await rm(OUT_DIR, { recursive: true, force: true });
await mkdir(OUT_DIR, { recursive: true });
await mkdir(`${PUBLIC}/script/mediaEmbed`, { recursive: true });
for (const [from, to] of componentCopies) {
  await copyFile(from, to);
}

for (const [name, sources] of Object.entries(bundles)) {
  const output = name.endsWith('.css') ? await buildCss(sources) : await buildJs(sources);
  await writeFile(`${OUT_DIR}/${name}`, output);
  console.log(`public/bundles/${name}  ${sources.length} files  ${(Buffer.byteLength(output) / 1024).toFixed(1)} KiB`);
}
