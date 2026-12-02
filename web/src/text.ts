// Текст в объектах: TipTap 3 + Yjs.
// Редактор монтируется только в объект, который сейчас правят; остальные — статичный HTML из Y.XmlFragment.
import type * as Y from 'yjs';
import { Editor, getSchema, type AnyExtension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, Color, FontFamily, FontSize } from '@tiptap/extension-text-style';
import { Placeholder } from '@tiptap/extensions';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { DOMSerializer } from '@tiptap/pm/model';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProseMirrorRootNode, yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap';
import { provider, um } from './sync';

const base: AnyExtension[] = [
  StarterKit.configure({
    heading: false, codeBlock: false, code: false, blockquote: false, horizontalRule: false,
    dropcursor: false, gapcursor: false, trailingNode: false, undoRedo: false,
    link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https', HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' } },
  }),
  TextStyle, Color, FontFamily, FontSize,
];
export const schema = getSchema(base);
const serializer = DOMSerializer.fromSchema(schema);

export function renderStatic(frag: Y.XmlFragment, el: HTMLElement) {
  try {
    const node = yXmlFragmentToProseMirrorRootNode(frag, schema);
    el.replaceChildren(serializer.serializeFragment(node.content));
  } catch {
    el.textContent = '';
  }
}
export type DocJSON = ReturnType<typeof yXmlFragmentToProsemirrorJSON>;
export const fragJSON = (frag: Y.XmlFragment): DocJSON => yXmlFragmentToProsemirrorJSON(frag);
export function fillFrag(frag: Y.XmlFragment, json: DocJSON) {
  try { if (json && Array.isArray((json as { content?: unknown[] }).content) && (json as { content: unknown[] }).content.length) prosemirrorJSONToYXmlFragment(schema, json, frag); } catch { /* пустой текст */ }
}

// ───────── редактор ─────────
export let editor: Editor | null = null;
export let editorObj: string | null = null;

const caretRender = (user: Record<string, string>) => {
  const c = document.createElement('span');
  c.className = 'rc-caret';
  c.style.setProperty('--c', user.color);
  const l = document.createElement('span');
  l.textContent = user.name;
  c.append(l);
  return c;
};

export function mountEditor(el: HTMLElement, frag: Y.XmlFragment, o: {
  id: string; placeholder: string; user: Record<string, unknown>;
  onUpdate: () => void; onSelection: () => void;
}) {
  unmountEditor();
  el.replaceChildren();
  const exts: AnyExtension[] = [
    ...base,
    Placeholder.configure({ placeholder: o.placeholder }),
    Collaboration.configure({ fragment: frag, yUndoOptions: { undoManager: um } }),
  ];
  if (provider) exts.push(CollaborationCaret.configure({ provider, user: o.user, render: caretRender, selectionRender: (u: Record<string, string>) => ({ nodeName: 'span', class: 'rc-sel', style: `background-color: ${u.color}2e` }) }));
  editor = new Editor({
    element: el,
    extensions: exts,
    editorProps: { attributes: { spellcheck: 'false', autocapitalize: 'sentences' } },
    onUpdate: o.onUpdate,
    onSelectionUpdate: o.onSelection,
  });
  editorObj = o.id;
  return editor;
}
export function unmountEditor() {
  if (!editor) return;
  const ed = editor;
  editor = null; editorObj = null;
  try { ed.destroy(); } catch { /* уже уничтожен */ }
}
/**
 * Каретка в точку клика (или в конец). Фокус — синхронно: команда focus() в TipTap откладывает его на кадр,
 * из-за чего теряются первые символы, а iOS не открывает клавиатуру (ей нужен фокус в том же жесте).
 */
export function placeCaret(at?: { x: number; y: number }) {
  if (!editor) return;
  const view = editor.view;
  view.focus();
  let sel: Selection | null = null;
  if (at) {
    const pos = view.posAtCoords({ left: at.x, top: at.y });
    if (pos) sel = TextSelection.near(view.state.doc.resolve(pos.pos));
  }
  view.dispatch(view.state.tr.setSelection(sel || Selection.atEnd(view.state.doc)));
}
export const editorEmpty = () => !editor || editor.state.doc.textContent.trim() === '';

// ───────── форматирование ─────────
export type Fmt = 'bold' | 'italic' | 'underline' | 'strike' | 'color' | 'font' | 'size';
export const FLAGS: Fmt[] = ['bold', 'italic', 'underline', 'strike'];

export const hasRange = () => !!editor && !editor.state.selection.empty;

/** Выделенный кусок текста */
export function applyRange(prop: Fmt, value?: string | number) {
  if (!editor) return;
  const c = editor.chain().focus();
  switch (prop) {
    case 'bold': c.toggleBold(); break;
    case 'italic': c.toggleItalic(); break;
    case 'underline': c.toggleUnderline(); break;
    case 'strike': c.toggleStrike(); break;
    case 'color': c.setColor(String(value)); break;
    case 'font': c.setFontFamily(String(value)); break;
    case 'size': c.setFontSize(`${value}px`); break;
  }
  c.run();
}

/** Снять отметку со всего текста (при «на весь объект» стиль переезжает в базовый стиль объекта) */
export function clearMark(frag: Y.XmlFragment, prop: Fmt, objId: string) {
  const run = (ed: Editor, keep: boolean) => {
    const { from, to } = ed.state.selection;
    const c = ed.chain().selectAll();
    switch (prop) {
      case 'bold': c.unsetBold(); break;
      case 'italic': c.unsetItalic(); break;
      case 'underline': c.unsetUnderline(); break;
      case 'strike': c.unsetStrike(); break;
      case 'color': c.unsetColor(); break;
      case 'font': c.unsetFontFamily(); break;
      case 'size': c.unsetFontSize(); break;
    }
    if (keep) c.setTextSelection({ from, to });
    c.run();
  };
  if (editor && editorObj === objId) { run(editor, true); return; }
  const ed = new Editor({ element: document.createElement('div'), extensions: [...base, Collaboration.configure({ fragment: frag })] });
  try { run(ed, false); } finally { ed.destroy(); }
}

/** Масштаб шрифта текста угловой ручкой: умножаем и размеры, заданные кусочкам */
export function scaleSizes(frag: Y.XmlFragment, k: number, objId: string) {
  const run = (ed: Editor) => {
    const { state } = ed;
    const mt = state.schema.marks.textStyle; if (!mt) return;
    const tr = state.tr;
    state.doc.descendants((node, pos) => {
      if (!node.isText) return;
      const m = node.marks.find(mm => mm.type === mt && mm.attrs.fontSize);
      const px = m ? parseFloat(String(m.attrs.fontSize)) : 0;
      if (!m || !px) return;
      tr.addMark(pos, pos + node.nodeSize, mt.create({ ...m.attrs, fontSize: `${Math.max(6, Math.min(400, Math.round(px * k)))}px` }));
    });
    if (tr.docChanged) ed.view.dispatch(tr);
  };
  if (editor && editorObj === objId) { run(editor); return; }
  const ed = new Editor({ element: document.createElement('div'), extensions: [...base, Collaboration.configure({ fragment: frag })] });
  try { run(ed); } finally { ed.destroy(); }
}

/** Состояние кнопок для выделенного куска */
export function rangeState() {
  if (!editor) return null;
  const a = editor.getAttributes('textStyle') as { color?: string; fontFamily?: string; fontSize?: string };
  return {
    bold: editor.isActive('bold'), italic: editor.isActive('italic'), underline: editor.isActive('underline'), strike: editor.isActive('strike'),
    color: a.color, font: a.fontFamily?.replace(/["']/g, '').split(',')[0].trim(), size: a.fontSize ? parseFloat(a.fontSize) : undefined,
  };
}
