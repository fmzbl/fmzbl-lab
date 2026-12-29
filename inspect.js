(() => {
  'use strict';

  /* ---------- Constants ---------- */
  const LIMITS = {
    files: 128,
    fileBytes: 256 * 1024,
    totalBytes: 1024 * 1024,
    depth: 8,
    modules: 64,
    fresReadBytes: 1024 * 1024,
    assetReadBytes: 256 * 1024
  };

  const CAPABILITY_NOTES = {
    'record-write': 'requests host-record write access',
    'state': 'persists plugin-owned state',
    'app': 'requests app-level actions',
    'ai': 'requests AI bridge',
    'rewrite': 'can propose reviewed source revisions',
    'computer': 'requests desktop control',
    'observe': 'reads workspace/window state',
    'propose': 'can queue operator-approved proposals'
  };
  const CAPABILITY_FALLBACK = 'declared capability · review in host docs';

  const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
  const MAX_FILE_ROWS = 200;

  const SAMPLE = {
    root: 'note-desk',
    manifest: `; Sample plugin. Read as text; never executed.
(include "lib/helper.cedr")

(plugin "note-desk"
  (api 1)
  (version "0.2.0")
  (capability state)
  (setting prefix "Note")
  (setting max-items "20")
  (page "Draft a note" draft)
  (tool draft "Format a note with the saved prefix.")
  (tool count "Return the stored note count as text.")
  (hook draft (text)
    (format-note (cedron-lab/setting "prefix") text))
  (hook count ()
    (cedron-lab/get "note-count" "0")))`,
    helper: `; Shared helper included by plugin.cedr.
(define (format-note prefix text)
  (string-append prefix ": " text))`
  };

  /* ---------- DOM references ---------- */
  const $ = id => document.getElementById(id);
  const ui = {
    dropzone: $('dropzone'),
    fileInput: $('file-input'),
    folderInput: $('folder-input'),
    loadSample: $('load-sample'),
    status: $('triage-status'),
    sampleCard: $('sample-card'),
    sampleCode: $('sample-code'),
    sampleHelper: $('sample-helper'),
    panel: $('results-panel'),
    empty: $('results-empty'),
    report: $('report')
  };

  /* ---------- Formatting helpers ---------- */
  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 2 : 1) + ' KiB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MiB';
  }

  function truncate(text, max) {
    const s = String(text);
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  function quoted(text) {
    return '"' + text + '"';
  }

  function shellArg(value) {
    const s = String(value || 'plugin.cedr');
    if (/^[A-Za-z0-9_./-]+$/.test(s)) return s;
    return '"' + s.replace(/(["\\$`])/g, '\\$1') + '"';
  }

  function pathDepth(path) {
    return Math.max(0, path.split('/').length - 1);
  }

  /* ---------- s-expression scanner ---------- */
  function scanSexpr(source) {
    const tokens = [];
    const errors = [];
    const stack = [];
    const len = source.length;
    let i = 0;
    let line = 1;

    while (i < len) {
      const ch = source[i];
      if (ch === '\n') { line++; i++; continue; }
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\v' || ch === '\u00a0' || ch === '\ufeff') { i++; continue; }
      if (ch === ';') {
        while (i < len && source[i] !== '\n') i++;
        continue;
      }
      if (ch === '"') {
        const startLine = line;
        let j = i + 1;
        let value = '';
        let closed = false;
        while (j < len) {
          const c = source[j];
          if (c === '\\') {
            if (j + 1 >= len) { value += '\\'; j++; break; }
            const n = source[j + 1];
            if (n === 'n') value += '\n';
            else if (n === 't') value += '\t';
            else if (n === 'r') value += '\r';
            else {
              if (n === '\n') line++;
              value += n;
            }
            j += 2;
            continue;
          }
          if (c === '"') { closed = true; j++; break; }
          if (c === '\n') line++;
          value += c;
          j++;
        }
        if (!closed) errors.push({ line: startLine, message: 'Unclosed string starting on line ' + startLine + '.' });
        tokens.push({ type: 'string', value, line: startLine, closed });
        i = j;
        continue;
      }
      if (ch === '(') {
        stack.push(tokens.length);
        tokens.push({ type: 'open', line });
        i++;
        continue;
      }
      if (ch === ')') {
        if (!stack.length) {
          errors.push({ line, message: "Unexpected ')' on line " + line + '.' });
          tokens.push({ type: 'close', line, match: -1 });
        } else {
          const openIdx = stack.pop();
          tokens[openIdx].match = tokens.length;
          tokens.push({ type: 'close', line, match: openIdx });
        }
        i++;
        continue;
      }
      let j = i;
      while (j < len) {
        const c = source[j];
        if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v' || c === '(' || c === ')' || c === '"' || c === ';') break;
        j++;
      }
      tokens.push({ type: 'atom', value: source.slice(i, j), line });
      i = j;
    }

    if (stack.length) {
      const outer = tokens[stack[0]];
      let message = "Unclosed '(' opened on line " + outer.line;
      if (stack.length > 1) {
        const inner = tokens[stack[stack.length - 1]];
        message += ' (and ' + (stack.length - 1) + ' more; innermost on line ' + inner.line + ')';
      }
      errors.push({ line: outer.line, message: message + '.' });
    }
    errors.sort((a, b) => a.line - b.line);
    return { tokens, errors };
  }

  function buildTree(tokens) {
    const root = { type: 'list', line: 1, items: [], virtual: true };
    const stack = [root];
    for (const tok of tokens) {
      const top = stack[stack.length - 1];
      if (tok.type === 'open') {
        const node = { type: 'list', line: tok.line, items: [] };
        top.items.push(node);
        stack.push(node);
      } else if (tok.type === 'close') {
        if (stack.length > 1) stack.pop();
      } else if (tok.type === 'string') {
        top.items.push({ type: 'string', value: tok.value, line: tok.line, closed: tok.closed });
      } else {
        top.items.push({ type: 'atom', value: tok.value, line: tok.line });
      }
    }
    return root;
  }

  const headOf = node => node && node.type === 'list' && node.items[0] && node.items[0].type === 'atom' ? node.items[0].value : null;
  const stringOf = node => node && node.type === 'string' ? node.value : null;
  const atomOrString = node => !node ? null : node.type === 'atom' || node.type === 'string' ? node.value : null;

  function describeNode(node) {
    if (node.type === 'string') return 'string literal';
    if (node.type === 'list') return 'list';
    return 'symbol "' + truncate(node.value, 24) + '"';
  }

  function summarizeTopForms(forms) {
    const counts = new Map();
    for (const form of forms) {
      let key;
      if (form.type === 'list') key = headOf(form) || 'list';
      else if (form.type === 'string') key = 'string';
      else key = 'atom';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts, ([name, count]) => ({ name, count }));
  }

  function hasControlChars(text) {
    return /[\u0000-\u001f\u007f]/.test(text);
  }

  /* ---------- Path checks ---------- */
  function pathProblems(p) {
    const probs = [];
    if (!p) { probs.push('empty path'); return probs; }
    if (p.includes('\0')) probs.push('control character in path');
    if (p.startsWith('/') || p.startsWith('\\') || /^[A-Za-z]:/.test(p)) probs.push('absolute path');
    if (p.includes('\\')) probs.push('backslash in path');
    const segs = p.split('/');
    if (segs.includes('..')) probs.push("'..' traversal segment");
    if (segs.includes('.')) probs.push("'.' segment");
    const inner = p.replace(/^\/+/, '');
    if (inner === '' || inner.split('/').includes('')) probs.push('empty path segment');
    return probs;
  }

  /* ---------- Manifest reader ---------- */
  function readManifest(entry) {
    const result = {
      found: false, name: null, version: null, api: null,
      hooks: [], settings: [], pages: [], tools: [], subscriptions: [], schedules: [],
      capabilities: [], issues: [], otherTop: [], pluginFormCount: 0, clauseCount: 0
    };
    if (!entry || !entry.tree) return result;

    const pluginForms = [];
    const otherTop = [];
    for (const form of entry.tree.items) {
      if (form.type === 'list' && headOf(form) === 'plugin') pluginForms.push(form);
      else otherTop.push(form);
    }
    result.pluginFormCount = pluginForms.length;
    result.otherTop = summarizeTopForms(otherTop);

    if (!pluginForms.length) {
      result.issues.push('No (plugin "...") form was found at the top level of ' + entry.path + '.');
      return result;
    }
    if (pluginForms.length > 1) {
      result.issues.push('Found ' + pluginForms.length + ' top-level (plugin ...) forms; a manifest must contain exactly one.');
    }
    result.found = true;
    const form = pluginForms[0];
    const nameNode = form.items[1];
    if (nameNode && nameNode.type === 'string') {
      result.name = nameNode.value;
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(result.name)) {
        result.issues.push('Plugin name ' + quoted(result.name) + ' should start with an ASCII letter or digit and use only letters, digits, "-" and "_".');
      }
    } else {
      result.issues.push('The (plugin ...) form on line ' + form.line + ' has no string name.');
    }

    const seen = {
      api: null, version: null,
      hooks: new Map(), settings: new Map(), pages: new Map(), tools: new Map(),
      capabilities: new Map(), topics: new Map(), schedules: new Map()
    };

    for (let i = 2; i < form.items.length; i++) {
      const item = form.items[i];
      if (item.type !== 'list') {
        result.issues.push('Unexpected ' + describeNode(item) + ' inside (plugin ...) on line ' + item.line + '; clauses must be lists.');
        continue;
      }
      const head = headOf(item);
      if (!head) {
        result.issues.push('A clause inside (plugin ...) on line ' + item.line + ' has no symbol name.');
        continue;
      }
      result.clauseCount++;

      if (head === 'api') {
        if (seen.api !== null) {
          result.issues.push('Duplicate (api ...) clause on line ' + item.line + ' (first on line ' + seen.api + ').');
        } else {
          seen.api = item.line;
          const val = atomOrString(item.items[1]);
          result.api = val;
          if (val !== '1') {
            result.issues.push('(api ' + (val === null ? '…' : val) + ') on line ' + item.line + ' is not supported; API 1 is the only accepted version.');
          }
        }
      } else if (head === 'version') {
        if (seen.version !== null) {
          result.issues.push('Duplicate (version ...) clause on line ' + item.line + ' (first on line ' + seen.version + ').');
        } else {
          seen.version = item.line;
          const v = stringOf(item.items[1]);
          if (v === null) {
            result.issues.push('(version ...) on line ' + item.line + ' must contain a string.');
          } else {
            result.version = v;
            if (!SEMVER.test(v)) {
              result.issues.push('Version ' + quoted(v) + ' on line ' + item.line + ' is not valid SemVer (expected MAJOR.MINOR.PATCH with optional -pre or +build).');
            }
          }
        }
      } else if (head === 'hook') {
        const name = atomOrString(item.items[1]);
        if (!name) {
          result.issues.push('(hook ...) on line ' + item.line + ' has no hook name.');
          continue;
        }
        if (seen.hooks.has(name)) {
          result.issues.push('Duplicate hook "' + name + '" on line ' + item.line + ' (first declared on line ' + seen.hooks.get(name) + ').');
          continue;
        }
        seen.hooks.set(name, item.line);
        const paramsNode = item.items[2];
        let params = [];
        if (!paramsNode || paramsNode.type !== 'list') {
          result.issues.push('Hook "' + name + '" on line ' + item.line + ' has no parameter list.');
        } else {
          params = paramsNode.items.map(atomOrString).filter(Boolean);
        }
        const body = Math.max(0, item.items.length - 3);
        if (body < 1) result.issues.push('Hook "' + name + '" on line ' + item.line + ' has no body expressions.');
        result.hooks.push({ name, params, body, line: item.line });
      } else if (head === 'setting') {
        const key = atomOrString(item.items[1]);
        if (!key) {
          result.issues.push('(setting ...) on line ' + item.line + ' has no key.');
          continue;
        }
        if (seen.settings.has(key)) {
          result.issues.push('Duplicate setting "' + key + '" on line ' + item.line + ' (first declared on line ' + seen.settings.get(key) + ').');
          continue;
        }
        seen.settings.set(key, item.line);
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(key)) {
          result.issues.push('Setting key "' + key + '" on line ' + item.line + ' should be a valid plugin-name style key (letters, digits, "-" and "_").');
        }
        const def = stringOf(item.items[2]);
        if (def === null) result.issues.push('Setting "' + key + '" on line ' + item.line + ' needs a string default.');
        result.settings.push({ name: key, def, line: item.line });
      } else if (head === 'page') {
        const title = stringOf(item.items[1]);
        const hook = atomOrString(item.items[2]);
        if (title === null) result.issues.push('(page ...) on line ' + item.line + ' needs a string title.');
        else if (hasControlChars(title) || title.length === 0) result.issues.push('Page title on line ' + item.line + ' must be nonempty single-line text.');
        if (!hook) result.issues.push('Page' + (title === null ? '' : ' "' + title + '"') + ' on line ' + item.line + ' needs a hook name.');
        if (title !== null) {
          if (seen.pages.has(title)) {
            result.issues.push('Duplicate page title "' + title + '" on line ' + item.line + ' (first on line ' + seen.pages.get(title) + ').');
          } else {
            seen.pages.set(title, item.line);
            result.pages.push({ title, hook, line: item.line });
          }
        }
      } else if (head === 'tool') {
        const hook = atomOrString(item.items[1]);
        const desc = stringOf(item.items[2]);
        if (!hook) {
          result.issues.push('(tool ...) on line ' + item.line + ' needs a hook name.');
          continue;
        }
        if (desc === null) result.issues.push('Tool "' + hook + '" on line ' + item.line + ' needs a string description.');
        else if (hasControlChars(desc) || desc.length === 0) result.issues.push('Tool "' + hook + '" on line ' + item.line + ' needs a nonempty single-line description.');
        if (seen.tools.has(hook)) {
          result.issues.push('Duplicate tool for hook "' + hook + '" on line ' + item.line + ' (first on line ' + seen.tools.get(hook) + ').');
        } else {
          seen.tools.set(hook, item.line);
          result.tools.push({ hook, desc, line: item.line });
        }
      } else if (head === 'capability') {
        const cap = atomOrString(item.items[1]);
        if (!cap) {
          result.issues.push('(capability ...) on line ' + item.line + ' has no capability name.');
        } else if (seen.capabilities.has(cap)) {
          result.issues.push('Duplicate capability "' + cap + '" on line ' + item.line + ' (first declared on line ' + seen.capabilities.get(cap) + ').');
        } else {
          seen.capabilities.set(cap, item.line);
          result.capabilities.push({ name: cap, line: item.line });
        }
      } else if (head === 'on') {
        const topic = stringOf(item.items[1]);
        const hook = atomOrString(item.items[2]);
        if (topic === null || !hook) {
          result.issues.push('(on ...) on line ' + item.line + ' needs a topic string and a hook name.');
        } else if (hasControlChars(topic) || topic.length === 0) {
          result.issues.push('Topic on line ' + item.line + ' must be nonempty single-line text.');
        } else if (seen.topics.has(topic)) {
          result.issues.push('Duplicate subscription to topic "' + topic + '" on line ' + item.line + ' (first on line ' + seen.topics.get(topic) + ').');
        } else {
          seen.topics.set(topic, item.line);
          result.subscriptions.push({ topic, hook, line: item.line });
        }
      } else if (head === 'every') {
        const seconds = atomOrString(item.items[1]);
        const hook = atomOrString(item.items[2]);
        if (!hook) result.issues.push('(every ...) on line ' + item.line + ' needs a hook name.');
        if (!/^[1-9][0-9]*$/.test(seconds || '')) result.issues.push('(every ...) on line ' + item.line + ' needs a positive integer interval in seconds.');
        if (hook) {
          if (seen.schedules.has(hook)) {
            result.issues.push('Hook "' + hook + '" has more than one schedule (line ' + item.line + ', first on line ' + seen.schedules.get(hook) + ').');
          } else {
            seen.schedules.set(hook, item.line);
            result.schedules.push({ seconds, hook, line: item.line });
          }
        }
      } else {
        result.issues.push('Unknown clause (' + head + ' ...) on line ' + item.line + '; the host may reject it.');
      }
    }

    const hookNames = new Set(result.hooks.map(h => h.name));
    for (const page of result.pages) {
      if (page.hook && !hookNames.has(page.hook)) {
        result.issues.push('Page "' + page.title + '" on line ' + page.line + ' refers to hook "' + page.hook + '", which is not declared in this manifest.');
      }
    }
    for (const tool of result.tools) {
      if (!hookNames.has(tool.hook)) {
        result.issues.push('Tool for hook "' + tool.hook + '" on line ' + tool.line + ' refers to a hook that is not declared in this manifest.');
      }
    }
    for (const sub of result.subscriptions) {
      if (!hookNames.has(sub.hook)) {
        result.issues.push('Subscription to topic "' + sub.topic + '" on line ' + sub.line + ' refers to hook "' + sub.hook + '", which is not declared in this manifest.');
      }
    }
    for (const sched of result.schedules) {
      if (!hookNames.has(sched.hook)) {
        result.issues.push('Schedule on line ' + sched.line + ' refers to hook "' + sched.hook + '", which is not declared in this manifest.');
      }
    }
    if (!result.hooks.length) result.issues.push('The manifest declares no hooks; a plugin needs at least one entry point.');
    return result;
  }

  /* ---------- Import and include extraction ---------- */
  function collectDirectives(root, filePath) {
    const imports = [];
    const includes = [];
    const walk = node => {
      if (!node || node.type !== 'list') return;
      const head = headOf(node);
      if (head === 'import') {
        if (node.items.length < 2) imports.push({ raw: null, display: '(import with no module name)', line: node.line, file: filePath });
        for (let i = 1; i < node.items.length; i++) {
          const spec = node.items[i];
          if (spec.type === 'string') {
            imports.push({ raw: spec.value, display: spec.value, line: spec.line, file: filePath, form: null });
          } else if (spec.type === 'list' && spec.items.length >= 1 && spec.items.every(it => it.type === 'atom' || it.type === 'string')) {
            const parts = spec.items.map(it => it.value);
            imports.push({ raw: parts.join('/'), display: parts.join('/'), line: spec.line, file: filePath, form: '(' + parts.join(' ') + ')' });
          } else {
            imports.push({ raw: null, display: '(malformed import; expected "name" or (namespace name))', line: spec.line, file: filePath });
          }
        }
        return;
      }
      if (head === 'include') {
        const arg = node.items[1];
        if (arg && arg.type === 'string') {
          includes.push({ raw: arg.value, display: arg.value, line: arg.line, file: filePath, extraArgs: node.items.length > 2 });
        } else {
          includes.push({ raw: null, display: '(include without a string path)', line: node.line, file: filePath });
        }
        return;
      }
      if (head === 'quote' || head === 'quasiquote') return;
      for (const child of node.items) walk(child);
    };
    walk(root);
    return { imports, includes };
  }

  function analyzeDirectives(records, recMap) {
    const directives = [];
    const importedModules = new Set();

    for (const rec of records) {
      if (!rec.isFres || !rec.tree) continue;
      const found = collectDirectives(rec.tree, rec.path);

      for (const inc of found.includes) {
        const d = { kind: 'include', display: inc.display, file: rec.path, line: inc.line, issues: [], status: 'ok', statusLabel: 'In bundle', targetText: '' };
        if (inc.raw === null) {
          d.issues.push(['Include on line ' + inc.line + ' has no string path.']);
          d.status = 'warn';
          d.statusLabel = 'Malformed';
        } else {
          if (inc.extraArgs) d.issues.push(['Include on line ' + inc.line + ' has extra arguments; expected one string path.']);
          const normalized = inc.raw.replace(/^(\.\/)+/, '');
          const probs = pathProblems(normalized);
          for (const prob of probs) d.issues.push(['Include path ', { code: inc.raw }, ' has a suspicious path: ' + prob + '.']);
          if (probs.length || inc.extraArgs) {
            d.status = 'warn';
            d.statusLabel = probs.length ? 'Suspicious path' : 'Review';
          } else {
            let target = normalized;
            if (!target.endsWith('.cedr') && recMap.has(target + '.cedr')) target += '.cedr';
            if (recMap.has(target)) {
              d.targetText = 'file ' + target + ' · present in the loaded bundle';
            } else {
              d.status = 'warn';
              d.statusLabel = 'Not in bundle';
              d.targetText = 'expected file ' + target;
              d.issues.push(['Included file ', { code: target }, ' was not found among the loaded files.']);
            }
          }
        }
        directives.push(d);
      }

      for (const imp of found.imports) {
        const d = { kind: 'import', display: imp.display, form: imp.form || null, file: rec.path, line: imp.line, issues: [], status: 'ok', statusLabel: 'In bundle', targetText: '' };
        if (imp.raw === null) {
          d.issues.push(['Malformed import on line ' + imp.line + '; expected a module name string or (namespace name).']);
          d.status = 'warn';
          d.statusLabel = 'Malformed';
          directives.push(d);
          continue;
        }
        importedModules.add(imp.raw);
        const isStd = imp.raw === 'std' || imp.raw.startsWith('std/');
        const probs = pathProblems(imp.raw);
        if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(imp.raw) && !probs.length) {
          probs.push('not a valid module name (use ASCII letters, digits, "-" and "_" separated by "/")');
        }
        if (imp.raw.endsWith('.cedr')) probs.push('import names are module names; the host appends .cedr (use include for file paths)');
        for (const prob of probs) d.issues.push(['Import ', { code: imp.display }, ' has a suspicious path: ' + prob + '.']);
        const target = imp.raw + '.cedr';
        const prefix = imp.form ? imp.form + ' → ' : '';
        if (probs.length) {
          d.status = 'warn';
          d.statusLabel = 'Suspicious path';
          d.targetText = 'expected ' + prefix + target;
        } else if (isStd) {
          d.status = 'embedded';
          d.statusLabel = 'Embedded std';
          d.targetText = 'embedded standard module · no local file needed';
        } else if (recMap.has(target)) {
          d.targetText = prefix + 'resolves to ' + target + ' · present in the loaded bundle';
        } else {
          d.status = 'warn';
          d.statusLabel = 'Not in bundle';
          d.targetText = 'expected ' + prefix + target;
          d.issues.push(['Imported module ', { code: imp.raw }, ' was not found in the loaded bundle (expected ', { code: target }, ').']);
        }
        directives.push(d);
      }
    }
    return { directives, moduleCount: importedModules.size };
  }

  /* ---------- Package reading ---------- */
  async function readRecord(path, file) {
    const size = typeof file.size === 'number' ? file.size : 0;
    const isFres = /\.cedr$/i.test(path);
    const rec = {
      path, size, depth: pathDepth(path), isFres, text: null, tree: null,
      scanErrors: [], topForms: 0, readSkipped: false, readError: null, invalidUtf8: false
    };
    const cap = isFres ? LIMITS.cedrReadBytes : LIMITS.assetReadBytes;
    if (size > cap) { rec.readSkipped = true; return rec; }
    try {
      const buffer = await file.arrayBuffer();
      rec.size = buffer.byteLength;
      const decoder = new TextDecoder('utf-8', { fatal: true });
      const lenient = new TextDecoder('utf-8');
      let text;
      try {
        text = decoder.decode(buffer);
      } catch {
        rec.invalidUtf8 = true;
        text = lenient.decode(buffer);
      }
      if (isFres) {
        rec.text = text;
        const scan = scanSexpr(text);
        rec.scanErrors = scan.errors;
        rec.tree = buildTree(scan.tokens);
        rec.topForms = rec.tree.items.length;
      }
    } catch (err) {
      rec.readError = err && err.message ? err.message : 'read error';
    }
    return rec;
  }

  async function analyzePackage(pkg) {
    if (!pkg.items || !pkg.items.length) throw new Error('No files were provided.');

    const records = [];
    const recMap = new Map();
    const duplicatePaths = [];
    const items = pkg.items.slice().sort((a, b) => a.path.localeCompare(b.path));
    for (const item of items) {
      if (recMap.has(item.path)) { duplicatePaths.push(item.path); continue; }
      const rec = await readRecord(item.path, item.file);
      records.push(rec);
      recMap.set(rec.path, rec);
    }

    /* Bundle limit and path checks */
    const limitIssues = [];
    for (const p of duplicatePaths) {
      limitIssues.push(['Duplicate path ', { code: p || '(empty)' }, ' appeared more than once in the loaded items; only the first was inspected.']);
    }
    if (pkg.readProblems && pkg.readProblems.length) {
      limitIssues.push(['Some dropped items could not be read: ', { code: pkg.readProblems.join(', ') }, '.']);
    }
    if (records.length > LIMITS.files) {
      limitIssues.push(['Bundle has ' + records.length + ' files; the host limit is ' + LIMITS.files + ' files.']);
    }
    let totalBytes = 0;
    let maxFile = 0;
    let maxDepth = 0;
    for (const rec of records) {
      totalBytes += rec.size;
      if (rec.size > maxFile) maxFile = rec.size;
      if (rec.depth > maxDepth) maxDepth = rec.depth;
    }
    if (totalBytes > LIMITS.totalBytes) {
      limitIssues.push(['Bundle total is ' + formatBytes(totalBytes) + '; the host limit is ' + formatBytes(LIMITS.totalBytes) + '.']);
    }
    for (const rec of records) {
      const probs = pathProblems(rec.path);
      for (const prob of probs) {
        limitIssues.push(['Path ', { code: rec.path || '(empty)' }, ' is not a valid bundle path: ' + prob + '.']);
      }
      if (rec.depth > LIMITS.depth) {
        limitIssues.push(['Path ', { code: rec.path }, ' is ' + rec.depth + ' directory levels deep; the host limit is ' + LIMITS.depth + '.']);
      }
      if (rec.size > LIMITS.fileBytes) {
        limitIssues.push([{ code: rec.path }, ' is ' + formatBytes(rec.size) + '; the host limit is ' + formatBytes(LIMITS.fileBytes) + ' per file.']);
      }
      if (rec.isFres && rec.readError) {
        limitIssues.push(['Could not read ', { code: rec.path }, ' (' + rec.readError + '); its content was not parsed.']);
      }
      if (rec.invalidUtf8) {
        limitIssues.push([{ code: rec.path }, ' is not valid UTF-8 text; the host expects UTF-8 text files.']);
      }
    }

    /* Entry selection */
    const entryIssues = [];
    let entry = null;
    if (pkg.mode === 'file') {
      entry = records[0] || null;
    } else {
      entry = records.find(r => r.path === 'plugin.cedr') || null;
      if (!entry) {
        const rootFres = records.filter(r => r.isFres && !r.path.includes('/'));
        if (rootFres.length === 1) {
          entry = rootFres[0];
          entryIssues.push(['No ', { code: 'plugin.cedr' }, ' at the bundle root; inspected ', { code: entry.path }, ' instead. A directory project uses ', { code: 'plugin.cedr' }, ' as its entry.']);
        } else {
          const candidates = records.filter(r => r.isFres && r.tree && r.tree.items.some(f => f.type === 'list' && headOf(f) === 'plugin'));
          if (candidates.length) {
            candidates.sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path));
            entry = candidates[0];
            entryIssues.push(['No ', { code: 'plugin.cedr' }, ' at the bundle root; inspected ', { code: entry.path }, ' because it contains a ', { code: '(plugin ...)' }, ' form.']);
          } else {
            entryIssues.push(['No ', { code: 'plugin.cedr' }, ' or other entry manifest was found in the loaded files.']);
          }
        }
      }
    }

    /* Manifest */
    let manifest;
    const manifestIssues = entryIssues.slice();
    if (!entry) {
      manifest = readManifest(null);
    } else if (!entry.isFres) {
      manifest = readManifest(null);
      manifestIssues.push(['Entry ', { code: entry.path }, ' does not have a .cedr extension; Cedron Lab plugin manifests are Cedron .cedr files.']);
    } else if (!entry.tree) {
      manifest = readManifest(null);
      manifestIssues.push(['Entry ', { code: entry.path }, ' could not be read' + (entry.readError ? ' (' + entry.readError + ')' : '') + ', so its manifest was not parsed.']);
    } else {
      if (entry.scanErrors.length) {
        manifestIssues.push(['The entry has syntax errors (see Syntax balance); manifest fields below are read best-effort from the remaining text.']);
      }
      if (entry.invalidUtf8) {
        manifestIssues.push(['The entry is not valid UTF-8 text; replacement characters were used while reading it.']);
      }
      manifest = readManifest(entry);
      manifestIssues.push(...manifest.issues);
    }
    for (const rec of records) {
      if (rec === entry || !rec.isFres || !rec.tree) continue;
      const pluginCount = rec.tree.items.filter(f => f.type === 'list' && headOf(f) === 'plugin').length;
      if (pluginCount > 0) {
        manifestIssues.push([{ code: rec.path }, ' declares a top-level ', { code: '(plugin ...)' }, ' form; only the entry manifest may declare one.']);
      }
    }

    /* Directives */
    const { directives, moduleCount } = analyzeDirectives(records, recMap);
    if (moduleCount > LIMITS.modules) {
      limitIssues.push(['Bundle imports ' + moduleCount + ' distinct modules; the host limit is ' + LIMITS.modules + '.']);
    }

    const fresRecords = records.filter(r => r.isFres);
    const directiveWarnCount = directives.filter(d => d.status === 'warn').length;
    const syntaxWarnCount = fresRecords.filter(r => !r.readSkipped && !r.readError && r.scanErrors.length).length;
    const warnCount = manifestIssues.length + limitIssues.length + directiveWarnCount + syntaxWarnCount;

    let modeLabel;
    if (pkg.mode === 'file') modeLabel = entry && !entry.isFres ? 'Single file' : 'Single .cedr file';
    else if (pkg.mode === 'sample') modeLabel = 'Sample project folder';
    else if (pkg.mode === 'folder') modeLabel = 'Project folder';
    else modeLabel = 'Project files';

    let commandPath = pkg.commandPath || '';
    let pathNote = pkg.pathNote || '';
    if (!commandPath) {
      commandPath = entry ? entry.path : 'plugin.cedr';
      if (!pathNote) pathNote = 'The path shown is the entry name this bench loaded. Replace it with the real file or folder path on your machine.';
    }
    if (!pathNote) {
      if (pkg.mode === 'sample') pathNote = 'The sample path is illustrative. Replace it with the real folder path on your machine.';
      else pathNote = 'Run this from the folder that contains the package, or replace the path with its absolute path.';
    }

    let entrySyntaxLabel;
    if (!entry) entrySyntaxLabel = 'No entry';
    else if (!entry.isFres) entrySyntaxLabel = 'Not a .cedr file';
    else if (entry.readSkipped) entrySyntaxLabel = 'Not parsed (over the 1 MiB read cap)';
    else if (entry.readError) entrySyntaxLabel = 'Could not read';
    else if (entry.scanErrors.length) entrySyntaxLabel = 'Issue on line ' + entry.scanErrors[0].line;
    else entrySyntaxLabel = 'Balanced · ' + entry.topForms + ' top-level form' + (entry.topForms === 1 ? '' : 's');

    return {
      pkg, records, recMap, entry, manifest, manifestIssues, limitIssues, directives, moduleCount,
      fresRecords, totalBytes, maxFile, maxDepth, warnCount, modeLabel, entrySyntaxLabel,
      commandPath, pathNote,
      title: manifest.found && manifest.name ? manifest.name : entry ? entry.path : pkg.label || 'Package'
    };
  }

  /* ---------- Safe DOM construction ---------- */
  function append(node, children) {
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      if (child instanceof Node) node.appendChild(child);
      else node.appendChild(document.createTextNode(String(child)));
    }
  }

  function h(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else node.setAttribute(key, value === true ? '' : String(value));
      }
    }
    append(node, children);
    return node;
  }

  function rich(parts) {
    const frag = document.createDocumentFragment();
    for (const part of parts.flat(Infinity)) {
      if (part === null || part === undefined || part === false) continue;
      if (typeof part === 'string' || typeof part === 'number') frag.appendChild(document.createTextNode(String(part)));
      else if (part instanceof Node) frag.appendChild(part);
      else if (part.code !== undefined) frag.appendChild(h('code', null, String(part.code)));
    }
    return frag;
  }

  function issueList(issues) {
    const ul = h('ul', { class: 'r-issues' });
    for (const issue of issues) ul.appendChild(h('li', null, rich([issue])));
    return ul;
  }

  function kv(label, value) {
    return h('div', null, h('dt', null, label), h('dd', null, value));
  }

  function card(title, countLabel, ...children) {
    return h('section', { class: 'r-card' },
      h('h3', null, title, countLabel ? h('span', { class: 'r-count' }, countLabel) : null),
      ...children);
  }

  function meterRow(label, valueText, ratio, over) {
    const fill = h('span', { class: 'meter-fill', 'aria-hidden': 'true' });
    fill.style.width = Math.max(0, Math.min(100, ratio * 100)).toFixed(1) + '%';
    return h('div', { class: 'meter' + (over ? ' over' : '') },
      h('span', { class: 'meter-label' }, label),
      h('span', { class: 'meter-value' }, valueText),
      h('span', { class: 'meter-track', 'aria-hidden': 'true' }, fill));
  }

  /* ---------- Report rendering ---------- */
  function renderReport(model) {
    const { records, entry, manifest, manifestIssues, limitIssues, directives, moduleCount, fresRecords } = model;
    const frag = document.createDocumentFragment();

    const head = h('header', { class: 'report-head' },
      h('div', null,
        h('p', { class: 'kicker' }, 'Static triage report'),
        h('h2', { id: 'report-title', class: 'report-title' }, model.title),
        h('p', { class: 'report-sub' },
          model.modeLabel + ' · ' + records.length + (records.length === 1 ? ' file' : ' files') + ' · ' + formatBytes(model.totalBytes) + ' · entry ',
          h('code', null, entry ? entry.path : 'not found'))),
      h('div', { class: 'verdicts' },
        h('span', { class: 'verdict' + (model.warnCount ? ' warn' : '') },
          model.warnCount ? model.warnCount + ' static warning' + (model.warnCount === 1 ? '' : 's') : 'No static warnings'),
        h('span', { class: 'verdict-note' }, 'Static checks only · not a safety verdict')));
    frag.appendChild(head);

    /* Manifest summary */
    const manifestCard = card('Manifest summary', manifest.found ? 'Entry manifest' : 'Not found',
      h('dl', { class: 'kv' },
        kv('Name', manifest.found ? (manifest.name || 'Not declared') : 'Not available'),
        kv('Version', manifest.version !== null ? manifest.version : (manifest.found ? '0.1.0 (assumed; not declared)' : 'N/A')),
        kv('API', manifest.api ? manifest.api : (manifest.found ? '1 (default)' : 'N/A')),
        kv('Package', model.modeLabel + ' · ' + records.length + (records.length === 1 ? ' file' : ' files')),
        kv('Entry', entry ? entry.path : 'Not found'),
        kv('Entry syntax', model.entrySyntaxLabel),
        kv('Manifest clauses', manifest.found ? String(manifest.clauseCount) : 'N/A'),
        kv('Other top-level forms', manifest.otherTop.length ? manifest.otherTop.map(t => t.name + ' ×' + t.count).join(', ') : (manifest.found ? 'None' : 'N/A'))));
    if (manifestIssues.length) manifestCard.appendChild(issueList(manifestIssues));
    frag.appendChild(manifestCard);

    /* Bundle limits */
    const limitsCard = card('Bundle limits', records.length + (records.length === 1 ? ' file' : ' files'),
      h('div', { class: 'meters' },
        meterRow('Files', records.length + ' of ' + LIMITS.files, records.length / LIMITS.files, records.length > LIMITS.files),
        meterRow('Largest file', formatBytes(model.maxFile) + ' of 256 KiB', model.maxFile / LIMITS.fileBytes, model.maxFile > LIMITS.fileBytes),
        meterRow('Total bundle size', formatBytes(model.totalBytes) + ' of 1 MiB', model.totalBytes / LIMITS.totalBytes, model.totalBytes > LIMITS.totalBytes),
        meterRow('Directory depth', model.maxDepth + ' of ' + LIMITS.depth + ' levels', model.maxDepth / LIMITS.depth, model.maxDepth > LIMITS.depth),
        meterRow('Imported modules', moduleCount + ' of ' + LIMITS.modules + ' distinct', moduleCount / LIMITS.modules, moduleCount > LIMITS.modules)));
    if (limitIssues.length) limitsCard.appendChild(issueList(limitIssues));
    limitsCard.appendChild(h('p', { class: 'r-note' },
      'Host limits: 128 files, 256 KiB per file, 1 MiB total, 8 directory levels and 64 distinct imported modules. Depth counts folders above each file, so ',
      h('code', null, 'plugin.cedr'), ' at the root is depth 0. Symlinks and special files are not visible through the browser File API; the host rejects them, along with absolute paths, ',
      h('code', null, '.'), ', ', h('code', null, '..'), ', backslashes and escapes.'));
    frag.appendChild(limitsCard);

    /* Capabilities */
    const capCard = card('Declared capabilities',
      manifest.capabilities.length + (manifest.capabilities.length === 1 ? ' request' : ' requests'),
      h('p', { class: 'cap-callout' },
        h('strong', null, 'Capabilities are requests enforced by the host, not proof of safety.'),
        ' A declared capability names an operation the plugin may call; the host grants or denies it at runtime. Read the hooks that use each one.'));
    if (manifest.capabilities.length) {
      const ul = h('ul', { class: 'cap-list' });
      for (const cap of manifest.capabilities) {
        const known = Object.prototype.hasOwnProperty.call(CAPABILITY_NOTES, cap.name);
        ul.appendChild(h('li', { class: 'cap-item' },
          h('div', { class: 'cap-top' },
            h('code', { class: 'cap-name' }, cap.name),
            h('span', { class: 'cap-tag' }, known ? 'host-gated request' : 'review in host docs')),
          h('p', { class: 'cap-note' }, known ? CAPABILITY_NOTES[cap.name] : CAPABILITY_FALLBACK)));
      }
      capCard.appendChild(ul);
    } else {
      capCard.appendChild(h('p', { class: 'decl-empty' },
        manifest.found
          ? 'No capabilities declared. Pure Cedron needs none; gated host procedures will be denied at runtime.'
          : 'No capabilities could be read because no plugin manifest was found.'));
    }
    frag.appendChild(capCard);

    /* Declarations */
    const hookItems = manifest.hooks.map(hook => h('li', null,
      h('span', { class: 'decl-name' }, hook.name),
      h('span', { class: 'decl-meta' }, '(' + [hook.name, ...hook.params].join(' ') + ') · ' + hook.body + ' body ' + (hook.body === 1 ? 'expression' : 'expressions'))));
    const hooksCard = card('Hooks', String(manifest.hooks.length));
    if (hookItems.length) {
      const ul = h('ul', { class: 'decl-list' });
      for (const li of hookItems) ul.appendChild(li);
      hooksCard.appendChild(ul);
    } else {
      hooksCard.appendChild(h('p', { class: 'decl-empty' }, manifest.found ? 'No hooks declared.' : 'No manifest read.'));
    }
    if (manifest.subscriptions.length || manifest.schedules.length) {
      const extras = [];
      for (const sub of manifest.subscriptions) extras.push('on ' + quoted(sub.topic) + ' → ' + (sub.hook || 'missing hook'));
      for (const sched of manifest.schedules) extras.push('every ' + (sched.seconds || '?') + 's → ' + (sched.hook || 'missing hook'));
      hooksCard.appendChild(h('p', { class: 'decl-sub' }, 'Also declared: ' + extras.join(' · ')));
    }

    const settingsCard = card('Settings', String(manifest.settings.length));
    if (manifest.settings.length) {
      const ul = h('ul', { class: 'decl-list' });
      for (const setting of manifest.settings) {
        const defNode = setting.def === null
          ? h('span', null, 'no string default')
          : h('span', null, 'default ', h('code', null, quoted(truncate(setting.def, 80))));
        ul.appendChild(h('li', null, h('span', { class: 'decl-name' }, setting.name), h('span', { class: 'decl-meta' }, defNode)));
      }
      settingsCard.appendChild(ul);
    } else {
      settingsCard.appendChild(h('p', { class: 'decl-empty' }, manifest.found ? 'No settings declared.' : 'No manifest read.'));
    }

    const pagesCard = card('Pages', String(manifest.pages.length));
    if (manifest.pages.length) {
      const ul = h('ul', { class: 'decl-list' });
      for (const page of manifest.pages) {
        ul.appendChild(h('li', null,
          h('span', { class: 'decl-name' }, page.title || '(untitled)'),
          h('span', { class: 'decl-meta' }, '→ hook ' + (page.hook || 'not specified'))));
      }
      pagesCard.appendChild(ul);
    } else {
      pagesCard.appendChild(h('p', { class: 'decl-empty' }, manifest.found ? 'No pages declared.' : 'No manifest read.'));
    }

    const toolsCard = card('Tools', String(manifest.tools.length));
    if (manifest.tools.length) {
      const ul = h('ul', { class: 'decl-list' });
      for (const tool of manifest.tools) {
        ul.appendChild(h('li', null,
          h('span', { class: 'decl-name' }, tool.hook),
          h('span', { class: 'decl-meta' }, tool.desc === null ? 'no description' : truncate(tool.desc, 140))));
      }
      toolsCard.appendChild(ul);
    } else {
      toolsCard.appendChild(h('p', { class: 'decl-empty' }, manifest.found ? 'No tools declared.' : 'No manifest read.'));
    }

    frag.appendChild(h('div', { class: 'decl-grid' }, hooksCard, settingsCard, pagesCard, toolsCard));

    /* Imports and includes */
    const dirCard = card('Imports & includes', directives.length + (directives.length === 1 ? ' path' : ' paths'));
    dirCard.appendChild(h('p', { class: 'r-lede' },
      'Imports load shared modules and includes pull in supporting files. Both resolve inside the bundle and share the plugin\'s capabilities exactly; splitting a plugin into files never adds authority.'));
    if (!directives.length) {
      const hasReadableFres = records.some(r => r.isFres && r.tree);
      dirCard.appendChild(h('p', { class: 'decl-empty' },
        hasReadableFres ? 'No import or include forms were found in the loaded .cedr files.' : 'No readable .cedr files to scan for imports or includes.'));
    } else {
      const ul = h('ul', { class: 'dir-list' });
      for (const d of directives) {
        const top = h('div', { class: 'dir-top' },
          h('span', { class: 'dir-kind' + (d.kind === 'include' ? ' is-include' : '') }, d.kind),
          h('code', { class: 'dir-path' }, d.display),
          h('span', { class: 'dir-state' + (d.status === 'warn' ? ' warn' : d.status === 'embedded' ? ' embedded' : '') }, d.statusLabel),
          h('span', { class: 'dir-src' }, d.file + ':' + d.line));
        const li = h('li', { class: 'dir-item' }, top);
        if (d.targetText) li.appendChild(h('div', { class: 'dir-target' }, d.targetText));
        if (d.issues.length) li.appendChild(issueList(d.issues));
        ul.appendChild(li);
      }
      dirCard.appendChild(ul);
    }
    frag.appendChild(dirCard);

    /* Syntax balance */
    const syntaxCard = card('Syntax balance', fresRecords.length + (fresRecords.length === 1 ? ' file' : ' files'));
    syntaxCard.appendChild(h('p', { class: 'r-lede' },
      'Each .cedr file is scanned as s-expressions. Comments (;) and string contents are skipped when balancing parentheses, with backslash escapes honored. This checks parenthesis and string balance only; it is not full script validation.'));
    if (!fresRecords.length) {
      syntaxCard.appendChild(h('p', { class: 'decl-empty' }, 'No .cedr files were found in the loaded package, so there was nothing to balance.'));
    } else {
      const ul = h('ul', { class: 'syntax-list' });
      for (const rec of fresRecords) {
        const li = h('li', { class: 'syntax-item' });
        let stateLabel = 'Balanced';
        let details = [];
        if (rec.readSkipped) {
          li.className = 'syntax-item bad';
          stateLabel = 'Not parsed';
          details = ['File is larger than the 1 MiB browser read cap. The host still rejects it for exceeding 256 KiB per file.'];
        } else if (rec.readError) {
          li.className = 'syntax-item bad';
          stateLabel = 'Unreadable';
          details = ['Could not read file: ' + rec.readError + '.'];
        } else if (rec.scanErrors.length) {
          li.className = 'syntax-item bad';
          stateLabel = 'Unbalanced';
          details = rec.scanErrors.map(e => e.message);
          if (rec.invalidUtf8) details.push('File is not valid UTF-8 text; replacement characters were used.');
        } else {
          li.className = 'syntax-item ok';
          details = ['Parentheses and strings balanced. ' + rec.topForms + ' top-level form' + (rec.topForms === 1 ? '' : 's') + '.'];
          if (rec.invalidUtf8) {
            li.className = 'syntax-item bad';
            stateLabel = 'Review';
            details.push('File is not valid UTF-8 text; replacement characters were used.');
          }
        }
        li.appendChild(h('code', { class: 'syntax-path' }, rec.path));
        li.appendChild(h('span', { class: 'syntax-state' }, stateLabel));
        for (const detail of details) li.appendChild(h('span', { class: 'syntax-detail' }, detail));
        ul.appendChild(li);
      }
      syntaxCard.appendChild(ul);
    }
    frag.appendChild(syntaxCard);

    /* Files */
    const filesCard = card('Files', records.length + (records.length === 1 ? ' file' : ' files'));
    if (!records.length) {
      filesCard.appendChild(h('p', { class: 'decl-empty' }, 'No files were loaded.'));
    } else {
      const ul = h('ul', { class: 'file-list' });
      for (const rec of records.slice(0, MAX_FILE_ROWS)) {
        const tags = [];
        if (entry && rec === entry) tags.push(h('span', { class: 'file-tag entry' }, 'entry'));
        if (rec.isFres) tags.push(h('span', { class: 'file-tag' }, 'cedr'));
        if (pathProblems(rec.path).length) tags.push(h('span', { class: 'file-tag warn' }, 'path'));
        if (rec.size > LIMITS.fileBytes) tags.push(h('span', { class: 'file-tag warn' }, 'over 256 KiB'));
        if (rec.depth > LIMITS.depth) tags.push(h('span', { class: 'file-tag warn' }, 'too deep'));
        if (rec.isFres && rec.scanErrors.length) tags.push(h('span', { class: 'file-tag warn' }, 'syntax'));
        if (rec.invalidUtf8) tags.push(h('span', { class: 'file-tag warn' }, 'not UTF-8'));
        if (rec.readSkipped) tags.push(h('span', { class: 'file-tag' }, 'not parsed'));
        ul.appendChild(h('li', { class: 'file-row' },
          h('code', { class: 'file-path' }, rec.path),
          h('span', { class: 'file-tags' }, tags),
          h('span', { class: 'file-size' }, formatBytes(rec.size))));
      }
      filesCard.appendChild(ul);
      if (records.length > MAX_FILE_ROWS) {
        filesCard.appendChild(h('p', { class: 'r-note' },
          'Showing the first ' + MAX_FILE_ROWS + ' of ' + records.length + ' files. Counts, limits and warnings above cover every loaded file.'));
      }
    }
    frag.appendChild(filesCard);

    /* Handoff */
    frag.appendChild(renderHandoff(model));

    ui.report.replaceChildren(frag);
  }

  function renderHandoff(model) {
    const command = 'cedron-lab plugin check ' + shellArg(model.commandPath);
    const copyStatus = h('span', { class: 'copy-status', role: 'status', 'aria-live': 'polite' });
    const copyBtn = h('button', { type: 'button', class: 'small-btn copy-btn' }, 'Copy command');
    copyBtn.addEventListener('click', () => copyCommand(command, copyStatus));

    return h('section', { class: 'handoff', 'aria-labelledby': 'handoff-title' },
      h('p', { class: 'kicker' }, 'Next step'),
      h('h3', { id: 'handoff-title' }, 'Confirm with the host before installing.'),
      h('p', null, 'Run the host validator on the same file or folder. It checks the manifest, hook definitions, modules and bundle rules with the real Cedron Lab parser.'),
      h('div', { class: 'cmd-row' },
        h('pre', { class: 'cmd', tabindex: '0', 'aria-label': 'Host check command' }, h('code', null, command)),
        copyBtn, copyStatus),
      h('p', null, model.pathNote),
      h('div', { class: 'handoff-links' },
        h('a', { href: 'plugins.html' }, 'Plugin workshop →'),
        h('a', { href: 'wiki-plugin-api.html' }, 'Plugin API reference →')),
      h('ul', { class: 'handoff-notes' },
        h('li', null, 'Host hooks are not executed in this browser. No plugin code was run, and no file left this tab.'),
        h('li', null, 'A standalone browser WebAssembly runtime cannot run plugin manifests; open Cedron Lab or use the ', h('code', null, 'cedron-lab'), ' CLI to check and try hooks.'),
        h('li', null, 'Symlinks and special files are not visible through the browser File API, so this bench cannot detect them. The host rejects symlinks, absolute paths, ', h('code', null, '..'), ', ', h('code', null, '.'), ', backslashes and escapes.'),
        h('li', null, 'Static triage, not a security audit. Review the source in Cedron Lab before installing.')));
  }

  async function copyCommand(text, statusEl) {
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch { ok = false; }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch { ok = false; }
    }
    statusEl.textContent = ok ? 'Copied.' : 'Copy failed. Select the command and copy it.';
    window.setTimeout(() => { if (statusEl.isConnected) statusEl.textContent = ''; }, 3500);
  }

  /* ---------- Status helpers ---------- */
  function setStatus(message, isError) {
    ui.status.textContent = message;
    ui.status.classList.toggle('is-error', Boolean(isError));
  }

  function showFailure(title, message) {
    ui.report.hidden = true;
    ui.report.replaceChildren();
    ui.empty.hidden = false;
    ui.empty.classList.add('is-error');
    ui.empty.replaceChildren(
      h('p', { class: 'kicker' }, 'Nothing to inspect'),
      h('h2', null, title),
      h('p', null, message));
  }

  function announce(report) {
    const m = report.manifest;
    const what = m.found && m.name
      ? 'manifest ' + m.name + ' ' + (m.version !== null ? m.version : '0.1.0 assumed')
      : (report.entry ? 'entry ' + report.entry.path : 'no entry manifest');
    const caps = m.capabilities.length;
    const hooks = m.hooks.length;
    const warnings = report.warnCount;
    setStatus(report.pkg.label + ' loaded: ' + what + ', ' + caps + ' capabilit' + (caps === 1 ? 'y' : 'ies') + ', ' + hooks + ' hook' + (hooks === 1 ? '' : 's') + '; ' + (warnings ? warnings + ' static warning' + (warnings === 1 ? '' : 's') + ' to review' : 'no static warnings') + '. Static triage only.', false);
  }

  /* ---------- Main run loop ---------- */
  let runId = 0;

  async function handlePackage(pkg) {
    const myRun = ++runId;
    ui.panel.setAttribute('aria-busy', 'true');
    setStatus('Reading ' + pkg.label + '…', false);
    try {
      const report = await analyzePackage(pkg);
      if (myRun !== runId) return;
      ui.empty.hidden = true;
      ui.empty.classList.remove('is-error');
      ui.report.hidden = false;
      renderReport(report);
      announce(report);
    } catch (err) {
      if (myRun !== runId) return;
      const message = err && err.message ? err.message : 'An unexpected read error occurred.';
      showFailure('The package could not be read.', message);
      setStatus('Could not read that package: ' + message, true);
    } finally {
      if (myRun === runId) ui.panel.removeAttribute('aria-busy');
    }
  }

  /* ---------- Input sources ---------- */
  function stripRoot(items) {
    if (!items.length) return { root: '', files: [] };
    const firstSegs = items.map(it => it.path.includes('/') ? it.path.split('/')[0] : null);
    const root = firstSegs[0];
    if (root && firstSegs.every(s => s === root)) {
      const stripped = items
        .map(it => ({ path: it.path.split('/').slice(1).join('/'), file: it.file }))
        .filter(it => it.path);
      if (stripped.length) return { root, files: stripped };
    }
    return { root: '', files: items };
  }

  function loadSample() {
    ui.sampleCard.hidden = false;
    ui.sampleCode.textContent = SAMPLE.manifest;
    ui.sampleHelper.textContent = SAMPLE.helper;
    const files = [
      { path: 'plugin.cedr', file: new File([SAMPLE.manifest], 'plugin.cedr', { type: 'text/plain' }) },
      { path: 'lib/helper.cedr', file: new File([SAMPLE.helper], 'helper.cedr', { type: 'text/plain' }) }
    ];
    handlePackage({
      mode: 'sample',
      label: 'Sample project ' + SAMPLE.root + '/',
      commandPath: SAMPLE.root + '/',
      pathNote: 'The sample path is illustrative. Replace it with the real folder path on your machine.',
      items: files
    });
  }

  function entryFile(entry) {
    return new Promise((resolve, reject) => entry.file(resolve, reject));
  }

  function readAllEntries(reader) {
    return new Promise((resolve, reject) => {
      const all = [];
      const step = () => reader.readEntries(batch => {
        if (!batch.length) { resolve(all); return; }
        all.push(...batch);
        step();
      }, reject);
      step();
    });
  }

  async function walkEntry(entry, prefix, out) {
    if (entry.isFile) {
      const file = await entryFile(entry);
      out.push({ path: (prefix ? prefix + '/' : '') + entry.name, file });
      return;
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const children = await readAllEntries(reader);
      const nextPrefix = prefix ? prefix + '/' + entry.name : entry.name;
      for (const child of children) await walkEntry(child, nextPrefix, out);
    }
  }

  async function handleDrop(dt) {
    const items = dt.items ? Array.from(dt.items) : [];
    const entries = [];
    for (const item of items) {
      if (item.kind !== 'file') continue;
      let entry = null;
      if (typeof item.webkitGetAsEntry === 'function') {
        try { entry = item.webkitGetAsEntry(); } catch { entry = null; }
      }
      if (entry) entries.push(entry);
      else {
        let file = null;
        if (typeof item.getAsFile === 'function') {
          try { file = item.getAsFile(); } catch { file = null; }
        }
        if (file) entries.push({ isFile: true, name: file.webkitRelativePath || file.name, __fallback: true, __file: file });
      }
    }
    if (!entries.length) {
      const files = dt.files ? Array.from(dt.files) : [];
      for (const file of files) entries.push({ isFile: true, name: file.webkitRelativePath || file.name, __fallback: true, __file: file });
    }
    if (!entries.length) {
      setStatus('No files were found in that drop. Try a .cedr file or a project folder.', true);
      return;
    }

    setStatus('Reading dropped items…', false);
    const collected = [];
    const dirNames = [];
    const problems = [];
    for (const entry of entries) {
      if (entry.__fallback) {
        collected.push({ path: entry.name.replace(/^\/+/, ''), file: entry.__file });
        continue;
      }
      if (entry.isDirectory) {
        dirNames.push(entry.name);
        try { await walkEntry(entry, '', collected); }
        catch { problems.push(entry.name + '/'); }
      } else if (entry.isFile) {
        try {
          const file = await entryFile(entry);
          collected.push({ path: entry.name, file });
        } catch { problems.push(entry.name); }
      }
    }
    if (!collected.length) {
      setStatus(problems.length ? 'The dropped items could not be read. Nothing to inspect.' : 'The dropped items contained no files.', true);
      return;
    }

    if (!dirNames.length) {
      const normalized = stripRoot(collected);
      if (normalized.root) {
        handlePackage({
          mode: 'folder', label: normalized.root + '/', commandPath: normalized.root + '/',
          items: normalized.files, readProblems: problems
        });
        return;
      }
      if (collected.length === 1) {
        const only = collected[0];
        handlePackage({
          mode: 'file', label: only.file.name || only.path, commandPath: only.file.name || only.path,
          items: [{ path: only.file.name || only.path, file: only.file }], readProblems: problems
        });
        return;
      }
      handlePackage({
        mode: 'loose', label: 'Dropped files (' + collected.length + ')', commandPath: null,
        items: collected, readProblems: problems
      });
      return;
    }

    if (dirNames.length === 1) {
      const root = dirNames[0];
      handlePackage({
        mode: 'folder', label: root + '/', commandPath: root + '/',
        items: collected, readProblems: problems
      });
      return;
    }
    handlePackage({
      mode: 'loose', label: dirNames.length + ' dropped folders', commandPath: null,
      items: collected, readProblems: problems
    });
  }

  /* ---------- Event wiring ---------- */
  ui.fileInput.addEventListener('change', () => {
    const file = ui.fileInput.files && ui.fileInput.files[0];
    ui.fileInput.value = '';
    if (!file) return;
    handlePackage({
      mode: 'file', label: file.name, commandPath: file.name,
      items: [{ path: file.name, file }]
    });
  });

  ui.folderInput.addEventListener('change', () => {
    const list = Array.from(ui.folderInput.files || []);
    ui.folderInput.value = '';
    if (!list.length) {
      setStatus('No files were found in that folder. Nothing to inspect.', true);
      return;
    }
    const raw = list.map(file => ({ path: (file.webkitRelativePath || file.name).replace(/^\/+/, ''), file }));
    const normalized = stripRoot(raw);
    const root = normalized.root;
    handlePackage({
      mode: 'folder',
      label: root ? root + '/' : 'Selected folder (' + normalized.files.length + ' files)',
      commandPath: root ? root + '/' : null,
      items: normalized.files
    });
  });

  ui.loadSample.addEventListener('click', loadSample);

  const hasFiles = event => {
    const dt = event.dataTransfer;
    if (!dt) return false;
    if (dt.types && Array.from(dt.types).includes('Files')) return true;
    return dt.items ? Array.from(dt.items).some(it => it.kind === 'file') : false;
  };

  let dragDepth = 0;
  ui.dropzone.addEventListener('dragenter', event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth++;
    ui.dropzone.classList.add('dragging');
  });
  ui.dropzone.addEventListener('dragover', event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    ui.dropzone.classList.add('dragging');
  });
  ui.dropzone.addEventListener('dragleave', () => {
    if (!ui.dropzone.classList.contains('dragging')) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) ui.dropzone.classList.remove('dragging');
  });
  ui.dropzone.addEventListener('drop', event => {
    event.preventDefault();
    dragDepth = 0;
    ui.dropzone.classList.remove('dragging');
    if (event.dataTransfer) handleDrop(event.dataTransfer);
  });
  window.addEventListener('dragover', event => {
    if (hasFiles(event)) event.preventDefault();
  });
  window.addEventListener('drop', event => {
    if (hasFiles(event)) event.preventDefault();
  });
})();
