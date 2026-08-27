import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
  indentWithTab,
  selectAll,
  toggleComment,
} from "@codemirror/commands";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completeAnyWord,
  completeFromList,
  completionKeymap,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { bracketMatching, foldGutter, indentUnit, syntaxTree, type LanguageSupport } from "@codemirror/language";
import { lintGutter, linter, type Diagnostic } from "@codemirror/lint";
import { oneDark } from "@codemirror/theme-one-dark";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { abbreviationTracker, EmmetKnownSyntax } from "@emmetio/codemirror6-plugin";
import { color } from "@uiw/codemirror-extensions-color";
import { indentationMarkers } from "@replit/codemirror-indentation-markers";
import { showMinimap } from "@replit/codemirror-minimap";
import { vim } from "@replit/codemirror-vim";
import {
  tsAutocompleteWorker,
  tsFacetWorker,
  tsHoverWorker,
  tsLinterWorker,
  tsSyncWorker,
} from "@valtown/codemirror-ts";
import { ClipboardText, Copy, FloppyDisk, Scissors, Sparkle, SquaresFour } from "@phosphor-icons/react";
import { showContextMenu, type ContextMenuItem } from "../ui/contextMenu";
import { inlinePredictionExtension } from "../../services/editor/inlinePrediction";
import { getTsWorker } from "../../services/editor/tsLanguageService";

type EditorPosition = { line: number; column: number; selection: number };
type CodeEditorProps = {
  value: string;
  filePath: string;
  isLargeFile: boolean;
  fontSize: number;
  lineWrap: boolean;
  tabSize: number;
  insertSpaces: boolean;
  vimMode: boolean;
  minimap: boolean;
  onChange: (value: string) => void;
  onPositionChange: (position: EditorPosition) => void;
  onSave: () => void;
  onFormat: () => void;
};
type LanguageServices = { support?: LanguageSupport; extensions?: Extension[]; completionSources?: CompletionSource[] };
const tsServicePattern = /\.(ts|js|mjs|cjs)$/i;

function emmetExtension(filePath: string): Extension | null {
  const syntax = /\.tsx$/i.test(filePath)
    ? EmmetKnownSyntax.tsx
    : /\.jsx$/i.test(filePath)
      ? EmmetKnownSyntax.jsx
      : /\.sass$/i.test(filePath)
        ? EmmetKnownSyntax.sass
        : /\.scss$/i.test(filePath)
          ? EmmetKnownSyntax.scss
          : /\.less$/i.test(filePath)
            ? EmmetKnownSyntax.less
            : /\.css$/i.test(filePath)
              ? EmmetKnownSyntax.css
              : /\.vue$/i.test(filePath)
                ? EmmetKnownSyntax.vue
                : /\.(html?|xhtml|xml)$/i.test(filePath)
                  ? EmmetKnownSyntax.html
                  : null;
  return syntax ? abbreviationTracker({ syntax }) : null;
}

const languageLoaders: Array<{ test: RegExp; load: (filePath: string) => Promise<LanguageServices> }> = [
  {
    test: /\.(tsx|ts|jsx|js|mjs|cjs)$/i,
    load: () =>
      import("@codemirror/lang-javascript").then(
        ({ autoCloseTags, javascript, localCompletionSource, scopeCompletionSource }) => ({
          support: javascript({ jsx: true, typescript: true }),
          extensions: [autoCloseTags],
          completionSources: [
            localCompletionSource,
            scopeCompletionSource({
              console: { log: null, error: null, warn: null },
              document: null,
              fetch: null,
              setTimeout: null,
            }),
          ],
        }),
      ),
  },
  {
    test: /\.(scss|sass)$/i,
    load: (filePath) =>
      import("@codemirror/lang-sass").then(({ sass, sassCompletionSource }) => ({
        support: sass({ indented: /\.sass$/i.test(filePath) }),
        completionSources: [sassCompletionSource],
      })),
  },
  {
    test: /\.less$/i,
    load: () =>
      import("@codemirror/lang-less").then(({ less, lessCompletionSource }) => ({
        support: less(),
        completionSources: [lessCompletionSource],
      })),
  },
  {
    test: /\.css$/i,
    load: () =>
      import("@codemirror/lang-css").then(({ css, cssCompletionSource }) => ({
        support: css(),
        completionSources: [cssCompletionSource],
      })),
  },
  {
    test: /\.(component|ng)\.html$/i,
    load: () =>
      Promise.all([import("@codemirror/lang-angular"), import("@codemirror/lang-html")]).then(
        ([{ angular }, { html, htmlCompletionSource }]) => ({
          support: angular({ base: html() }),
          completionSources: [htmlCompletionSource],
        }),
      ),
  },
  {
    test: /\.(html?|xhtml)$/i,
    load: () =>
      import("@codemirror/lang-html").then(({ html, htmlCompletionSource }) => ({
        support: html(),
        completionSources: [htmlCompletionSource],
      })),
  },
  {
    test: /(^|\/)package\.json$/i,
    load: async () => {
      const [{ jsonSchema }, { default: packageJsonSchema }] = await Promise.all([
        import("@valtown/codemirror-json-schema"),
        import("../../data/schemas/package-json.schema.json"),
      ]);
      return { extensions: jsonSchema(packageJsonSchema as Parameters<typeof jsonSchema>[0]) };
    },
  },
  {
    test: /\.(json|jsonc)$/i,
    load: () =>
      import("@codemirror/lang-json").then(({ json, jsonParseLinter }) => ({
        support: json(),
        extensions: [linter(jsonParseLinter(), { delay: 500 })],
      })),
  },
  {
    test: /\.(md|mdx|markdown)$/i,
    load: () => import("@codemirror/lang-markdown").then(({ markdown }) => ({ support: markdown() })),
  },
  { test: /\.(ya?ml)$/i, load: () => import("@codemirror/lang-yaml").then(({ yaml }) => ({ support: yaml() })) },
  { test: /\.py$/i, load: () => import("@codemirror/lang-python").then(({ python }) => ({ support: python() })) },
  {
    test: /\.mysql$/i,
    load: () =>
      import("@codemirror/lang-sql").then(({ MySQL, keywordCompletionSource, sql }) => ({
        support: sql({ dialect: MySQL }),
        completionSources: [keywordCompletionSource(MySQL)],
      })),
  },
  {
    test: /\.(pgsql|postgres|psql)$/i,
    load: () =>
      import("@codemirror/lang-sql").then(({ PostgreSQL, keywordCompletionSource, sql }) => ({
        support: sql({ dialect: PostgreSQL }),
        completionSources: [keywordCompletionSource(PostgreSQL)],
      })),
  },
  {
    test: /\.sql$/i,
    load: () =>
      import("@codemirror/lang-sql").then(({ SQLite, keywordCompletionSource, sql }) => ({
        support: sql({ dialect: SQLite }),
        completionSources: [keywordCompletionSource(SQLite)],
      })),
  },
  { test: /\.(xml|svg)$/i, load: () => import("@codemirror/lang-xml").then(({ xml }) => ({ support: xml() })) },
  { test: /\.vue$/i, load: () => import("@codemirror/lang-vue").then(({ vue }) => ({ support: vue() })) },
  {
    test: /\.(c|h|cpp|cxx|cc|hpp)$/i,
    load: () => import("@codemirror/lang-cpp").then(({ cpp }) => ({ support: cpp() })),
  },
  { test: /\.java$/i, load: () => import("@codemirror/lang-java").then(({ java }) => ({ support: java() })) },
  { test: /\.go$/i, load: () => import("@codemirror/lang-go").then(({ go }) => ({ support: go() })) },
  { test: /\.rs$/i, load: () => import("@codemirror/lang-rust").then(({ rust }) => ({ support: rust() })) },
  { test: /\.php$/i, load: () => import("@codemirror/lang-php").then(({ php }) => ({ support: php() })) },
  { test: /\.(jinja|j2)$/i, load: () => import("@codemirror/lang-jinja").then(({ jinja }) => ({ support: jinja() })) },
  { test: /\.liquid$/i, load: () => import("@codemirror/lang-liquid").then(({ liquid }) => ({ support: liquid() })) },
  {
    test: /\.(lezer|grammar)$/i,
    load: () => import("@codemirror/lang-lezer").then(({ lezer }) => ({ support: lezer() })),
  },
  { test: /\.(wast|wat)$/i, load: () => import("@codemirror/lang-wast").then(({ wast }) => ({ support: wast() })) },
];

const sharedCompletionSource = completeFromList([
  { label: "TODO", type: "keyword" },
  { label: "FIXME", type: "keyword" },
  { label: "console.log", type: "function" },
  { label: "import", type: "keyword" },
  { label: "export", type: "keyword" },
  { label: "async", type: "keyword" },
]);

function syntaxDiagnostics(editor: { state: EditorState }, message: string) {
  const diagnostics: Diagnostic[] = [];
  syntaxTree(editor.state).iterate({
    enter: (node) => {
      if (node.type.isError && node.from !== node.to)
        diagnostics.push({ from: node.from, to: node.to, severity: "error", message });
    },
  });
  return diagnostics;
}

function editorTheme(fontSize: number) {
  const lineHeight = `${Math.round(fontSize * 1.75)}px`;
  return EditorView.theme({
    "&": { height: "100%", minWidth: "0", maxWidth: "100%", overflow: "hidden", background: "var(--ui-editor)" },
    ".cm-scroller": {
      minWidth: "0",
      overflow: "auto",
      fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace',
      fontSize: `${fontSize}px`,
      lineHeight,
    },
    ".cm-content": { padding: "18px 0 64px" },
    ".cm-gutters": { background: "var(--ui-editor)", color: "var(--ui-faint)", border: "none" },
    ".cm-activeLine": { background: "color-mix(in srgb, var(--ui-text) 4%, transparent)" },
    ".cm-activeLineGutter": {
      background: "color-mix(in srgb, var(--ui-accent) 14%, transparent)",
      color: "var(--ui-accent-strong)",
    },
  });
}

export function CodeEditor({
  value,
  filePath,
  isLargeFile,
  fontSize,
  lineWrap,
  tabSize,
  insertSpaces,
  vimMode,
  minimap,
  onChange,
  onPositionChange,
  onSave,
  onFormat,
}: CodeEditorProps) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const changeHandler = useRef(onChange);
  const positionHandler = useRef(onPositionChange);
  const saveHandler = useRef(onSave);
  const formatHandler = useRef(onFormat);
  const initialValue = useRef(value);
  const [languageServices, setLanguageServices] = useState<LanguageServices | null>(null);

  useEffect(() => {
    changeHandler.current = onChange;
  }, [onChange]);

  useEffect(() => {
    positionHandler.current = onPositionChange;
  }, [onPositionChange]);
  useEffect(() => {
    saveHandler.current = onSave;
  }, [onSave]);
  useEffect(() => {
    formatHandler.current = onFormat;
  }, [onFormat]);

  useEffect(() => {
    initialValue.current = value;
  }, [value]);

  useEffect(() => {
    const loader = isLargeFile ? undefined : languageLoaders.find((candidate) => candidate.test.test(filePath));
    let cancelled = false;
    void (
      loader
        ? loader.load(filePath).then((services) => {
            const emmet = emmetExtension(filePath);
            return emmet ? { ...services, extensions: [...(services.extensions ?? []), emmet] } : services;
          })
        : Promise.resolve(null)
    ).then(
      (services) => {
        if (!cancelled) setLanguageServices(services);
      },
      () => {
        if (!cancelled) setLanguageServices(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [filePath, isLargeFile]);

  useEffect(() => {
    if (!host.current) return;
    const reportPosition = (state: EditorState) => {
      const range = state.selection.main;
      const line = state.doc.lineAt(range.head);
      positionHandler.current({
        line: line.number,
        column: range.head - line.from + 1,
        selection: Math.abs(range.to - range.from),
      });
    };
    const languageExtensions = languageServices
      ? [languageServices.support, ...(languageServices.extensions ?? [])].filter(
          (extension): extension is Extension => extension !== undefined,
        )
      : [];
    view.current = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: initialValue.current,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          history(),
          highlightActiveLine(),
          oneDark,
          EditorState.tabSize.of(tabSize),
          indentUnit.of(insertSpaces ? " ".repeat(tabSize) : "\t"),
          color,
          indentationMarkers({ highlightActiveBlock: true }),
          ...(minimap
            ? [
                showMinimap.of({
                  displayText: "blocks",
                  showOverlay: "always",
                  create: () => ({ dom: document.createElement("div") }),
                }),
              ]
            : []),
          ...(vimMode ? [vim()] : []),
          ...(lineWrap ? [EditorView.lineWrapping] : []),
          ...(isLargeFile
            ? []
            : [
                foldGutter(),
                bracketMatching(),
                highlightSelectionMatches(),
                ...languageExtensions,
                closeBrackets(),
                autocompletion({
                  override: [
                    completeAnyWord,
                    sharedCompletionSource,
                    ...(tsServicePattern.test(filePath) ? [tsAutocompleteWorker()] : []),
                    ...(languageServices?.completionSources ?? []),
                  ],
                }),
                ...(tsServicePattern.test(filePath)
                  ? [
                      tsFacetWorker.of({ path: `/${filePath.replace(/^\.?\//, "")}`, worker: getTsWorker() }),
                      tsSyncWorker(),
                      tsLinterWorker({ diagnosticCodesToIgnore: [6133] }),
                      tsHoverWorker(),
                    ]
                  : []),
                inlinePredictionExtension(),
                lintGutter(),
                linter(
                  (editor) => {
                    const diagnostics: Diagnostic[] = [];
                    for (let lineNumber = 1; lineNumber <= editor.state.doc.lines; lineNumber += 1) {
                      const line = editor.state.doc.line(lineNumber);
                      const match = /\s+$/.exec(line.text);
                      if (match)
                        diagnostics.push({
                          from: line.to - match[0].length,
                          to: line.to,
                          severity: "warning",
                          message: t("editor.trailingWhitespace"),
                        });
                    }
                    diagnostics.push(...syntaxDiagnostics(editor, t("editor.syntaxError")));
                    return diagnostics;
                  },
                  { delay: 700 },
                ),
              ]),
          keymap.of([
            ...(isLargeFile
              ? [...defaultKeymap, ...historyKeymap]
              : [...defaultKeymap, ...historyKeymap, ...searchKeymap, ...closeBracketsKeymap, ...completionKeymap]),
            {
              key: "Mod-s",
              run: () => {
                saveHandler.current();
                return true;
              },
            },
            {
              key: "Shift-Alt-f",
              run: () => {
                if (!isLargeFile) formatHandler.current();
                return true;
              },
            },
            { key: "Mod-/", run: toggleComment },
            { key: "Mod-]", run: indentMore },
            { key: "Mod-[", run: indentLess },
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) changeHandler.current(update.state.doc.toString());
            if (update.selectionSet) reportPosition(update.state);
          }),
          editorTheme(fontSize),
        ],
      }),
    });
    reportPosition(view.current.state);
    const focusFrame = requestAnimationFrame(() => view.current?.focus());
    const mountedView = view.current;
    void document.fonts?.ready?.then(() => {
      if (view.current === mountedView) mountedView.requestMeasure();
    });
    return () => {
      cancelAnimationFrame(focusFrame);
      view.current?.destroy();
    };
  }, [filePath, fontSize, insertSpaces, isLargeFile, languageServices, lineWrap, minimap, t, tabSize, vimMode]);

  useEffect(() => {
    const currentView = view.current;
    if (currentView && currentView.state.doc.toString() !== value) {
      currentView.dispatch({ changes: { from: 0, to: currentView.state.doc.length, insert: value } });
    }
  }, [value]);

  const openEditorMenu = (x: number, y: number) => {
    const currentView = view.current;
    if (!currentView) return;
    const items: ContextMenuItem[] = [
      {
        label: t("context.cut"),
        icon: Scissors,
        onSelect: () => {
          currentView.contentDOM.focus();
          document.execCommand("cut");
        },
      },
      {
        label: t("context.copy"),
        icon: Copy,
        onSelect: () => document.execCommand("copy"),
      },
      {
        label: t("context.paste"),
        icon: ClipboardText,
        disabled: !navigator.clipboard,
        onSelect: () => {
          void navigator.clipboard.readText().then((text) => {
            if (!text) return;
            currentView.dispatch(currentView.state.replaceSelection(text));
            currentView.focus();
          });
        },
      },
      {
        label: t("context.selectAll"),
        icon: SquaresFour,
        onSelect: () => {
          selectAll(currentView);
          currentView.focus();
        },
      },
      { kind: "separator" },
      {
        label: t("editor.format"),
        icon: Sparkle,
        shortcut: "Shift Alt F",
        disabled: isLargeFile,
        onSelect: () => formatHandler.current(),
      },
      {
        label: t("editor.saveShortcut"),
        icon: FloppyDisk,
        shortcut: "Ctrl S",
        onSelect: () => saveHandler.current(),
      },
    ];
    showContextMenu(x, y, items);
  };

  return (
    <div
      className="h-full min-h-0 min-w-0 overflow-hidden"
      ref={host}
      onContextMenu={(event) => {
        event.preventDefault();
        openEditorMenu(event.clientX, event.clientY);
      }}
    />
  );
}
